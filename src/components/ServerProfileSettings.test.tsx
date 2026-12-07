import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type { DefaultPermissions, Server, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { AdminPanelHarness } from '../test/AdminPanelHarness';

const mocks = vi.hoisted(() => ({
  getDefaultPermissions: vi.fn(),
  update: vi.fn(),
  uploadImage: vi.fn(),
  cropImage: vi.fn(),
  // Lo que "elige" el usuario en el recortador (croppedAreaPixels).
  cropArea: { x: 10, y: 20, width: 300, height: 300 },
}));

// react-easy-crop necesita layout real (jsdom no mide): un recortador falso que
// muestra lo que recibió y entrega un recorte apenas monta, como al cargar la imagen.
vi.mock('react-easy-crop', async () => {
  const { useEffect } = await import('react');
  function FakeCropper(props: {
    aspect: number;
    cropShape: string;
    image: string;
    zoom: number;
    onCropComplete?: (area: unknown, pixels: unknown) => void;
  }) {
    useEffect(() => {
      props.onCropComplete?.({ x: 0, y: 0, width: 100, height: 100 }, mocks.cropArea);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div
        data-aspect={props.aspect}
        data-image={props.image}
        data-shape={props.cropShape}
        data-testid="cropper"
        data-zoom={props.zoom}
      />
    );
  }
  return { default: FakeCropper };
});

// canvas no existe en jsdom: el recorte se prueba aparte (cropImage.test.ts).
vi.mock('./cropImage', () => ({ cropImage: mocks.cropImage }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    serversApi: {
      ...actual.serversApi,
      getDefaultPermissions: mocks.getDefaultPermissions,
      update: mocks.update,
    },
    mediaApi: { ...actual.mediaApi, uploadImage: mocks.uploadImage },
  };
});

const MEDIA = 'http://localhost:9000/discordia-media';

const baseServer: ServerSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Discordia',
  iconUrl: null,
  bannerUrl: null,
  ownerId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const permissions = (canManage: boolean): DefaultPermissions => ({
  serverId: baseServer.id,
  permissions: ['MENTION_ROLES'],
  canManage,
});

const saved = (overrides: Partial<Server> = {}): Server => ({
  ...baseServer,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-10-29T15:00:00.000Z',
  ...overrides,
});

const imageFile = (type: string, size = 1024, name = 'image') => {
  const file = new File(['x'], `${name}.${type.split('/')[1]}`, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const pick = (field: 'icon' | 'banner', file: File) =>
  fireEvent.change(screen.getByTestId(`server-${field}-input`), { target: { files: [file] } });

const cropTitle = { icon: 'Recortar ícono', banner: 'Recortar banner' } as const;
const cropDialog = (field: 'icon' | 'banner') =>
  screen.findByRole('dialog', { name: cropTitle[field] });

/** Elige el archivo y confirma el recorte, como el usuario. */
const pickAndApply = async (field: 'icon' | 'banner', file: File) => {
  pick(field, file);
  const dialog = await cropDialog(field);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: cropTitle[field] })).toBeNull());
};

/** Lo que devuelve el recorte: WebP chico, con nombre propio por imagen. */
const croppedFile = (name: string, size = 1000) => imageFile('image/webp', size, name);

const renderModal = (server: ServerSummary = baseServer, canManage = true) => {
  mocks.getDefaultPermissions.mockResolvedValue(permissions(canManage));
  const onServerSaved = vi.fn();
  render(
    <AdminPanelHarness isOwner onServerSaved={onServerSaved} server={server} tab="general" />,
  );
  return { onServerSaved };
};

const nameInput = () => screen.findByRole('textbox', { name: 'Nombre del servidor' });
const saveButton = () => screen.getByRole('button', { name: 'Guardar cambios' });

beforeEach(() => {
  mocks.getDefaultPermissions.mockReset();
  mocks.update.mockReset();
  mocks.uploadImage.mockReset();
  mocks.cropImage
    .mockReset()
    .mockImplementation(async (_src: string, _area: unknown, output: { name: string }) =>
      croppedFile(output.name),
    );
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  let previews = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++previews}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('ServerProfileSettings: información del servidor (SCRUM-53)', () => {
  it('is only shown with canManage', async () => {
    renderModal(baseServer, false);
    await screen.findByRole('checkbox', { name: /mencionen roles/i });
    expect(screen.queryByRole('heading', { name: 'Información del servidor' })).toBeNull();
  });

  it('uploads the new icon and banner and saves name, icon and banner (CA1)', async () => {
    const user = userEvent.setup();
    mocks.uploadImage
      .mockResolvedValueOnce(`${MEDIA}/server_icon/new.png`)
      .mockResolvedValueOnce(`${MEDIA}/server_banner/new.webp`);
    const response = saved({
      name: 'Nuevo nombre',
      iconUrl: `${MEDIA}/server_icon/new.png`,
      bannerUrl: `${MEDIA}/server_banner/new.webp`,
    });
    mocks.update.mockResolvedValueOnce(response);
    const { onServerSaved } = renderModal();

    const input = await nameInput();
    await user.clear(input);
    await user.type(input, '  Nuevo nombre ');
    await pickAndApply('icon', imageFile('image/png', 2048, 'icon'));
    await pickAndApply('banner', imageFile('image/jpeg', 4096, 'banner'));
    // object URLs: 1 y 3 son los originales (recortador), 2 y 4 los recortes.
    expect(screen.getByRole('img', { name: 'Ícono de Nuevo nombre' })).toHaveAttribute(
      'src',
      'blob:preview-2',
    );
    expect(screen.getByRole('img', { name: 'Banner de Nuevo nombre' })).toHaveAttribute(
      'src',
      'blob:preview-4',
    );
    await user.click(saveButton());

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    const [croppedIcon, croppedBanner] = await Promise.all(
      mocks.cropImage.mock.results.map((result) => result.value as Promise<File>),
    );
    expect(mocks.uploadImage.mock.calls).toEqual([
      ['server_icon', { contentType: 'image/webp', sizeBytes: 1000 }, croppedIcon],
      ['server_banner', { contentType: 'image/webp', sizeBytes: 1000 }, croppedBanner],
    ]);
    expect(mocks.update).toHaveBeenCalledWith(baseServer.id, {
      name: 'Nuevo nombre',
      iconUrl: `${MEDIA}/server_icon/new.png`,
      bannerUrl: `${MEDIA}/server_banner/new.webp`,
    });
    expect(onServerSaved).toHaveBeenCalledWith(response);
  });

  it('sends only what changed', async () => {
    const user = userEvent.setup();
    mocks.update.mockResolvedValueOnce(saved({ name: 'Solo nombre' }));
    renderModal({ ...baseServer, iconUrl: `${MEDIA}/server_icon/old.png` });

    const input = await nameInput();
    expect(saveButton()).toBeDisabled();
    await user.clear(input);
    await user.type(input, 'Solo nombre');
    await user.click(saveButton());

    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update).toHaveBeenCalledWith(baseServer.id, { name: 'Solo nombre' });
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it('removing the icon and the banner sends null', async () => {
    const user = userEvent.setup();
    mocks.update.mockResolvedValueOnce(saved());
    renderModal({
      ...baseServer,
      iconUrl: `${MEDIA}/server_icon/old.png`,
      bannerUrl: `${MEDIA}/server_banner/old.png`,
    });

    expect(await screen.findByRole('img', { name: 'Banner de Discordia' })).toHaveAttribute(
      'src',
      `${MEDIA}/server_banner/old.png`,
    );
    await user.click(screen.getByRole('button', { name: 'Quitar ícono' }));
    await user.click(screen.getByRole('button', { name: 'Quitar banner' }));
    expect(screen.getByText('Sin banner')).toBeVisible();
    await user.click(saveButton());

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(baseServer.id, { iconUrl: null, bannerUrl: null }),
    );
  });

  it('a wrong format is rejected when picking it and does not open the cropper', async () => {
    renderModal();
    await nameInput();

    pick('icon', imageFile('image/gif'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El ícono tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/server_icon/);
    pick('banner', imageFile('application/pdf'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El banner tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    expect(screen.queryByRole('dialog', { name: /Recortar/ })).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(saveButton()).toBeDisabled();
  });

  it('the size limit applies to the cropped image, not to the original', async () => {
    renderModal();
    await nameInput();

    // Una foto de 12 MB del celular pasa: el recorte la achica.
    await pickAndApply('banner', imageFile('image/jpeg', 12 * 1024 * 1024));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('img', { name: 'Banner de Discordia' })).toHaveAttribute(
      'src',
      'blob:preview-2',
    );

    // Si aun recortada supera 5 MB, se avisa y no se usa.
    mocks.cropImage.mockResolvedValueOnce(croppedFile('server-icon', 5 * 1024 * 1024 + 1));
    await pickAndApply('icon', imageFile('image/png'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El ícono tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    expect(screen.queryByRole('img', { name: 'Ícono de Discordia' })).toBeNull();
  });

  it.each([
    ['icon', 'Recortar ícono', 1, 'round', { maxWidth: 512, maxHeight: 512, name: 'server-icon' }],
    [
      'banner',
      'Recortar banner',
      16 / 9,
      'rect',
      { maxWidth: 1600, maxHeight: 900, name: 'server-banner' },
    ],
  ] as const)(
    'picking a %s opens the cropper with its aspect and shape, and Aplicar uses the crop',
    async (field, title, aspect, shape, output) => {
      renderModal();
      await nameInput();
      pick(field, imageFile('image/png'));

      const dialog = await screen.findByRole('dialog', { name: title });
      const cropper = within(dialog).getByTestId('cropper');
      expect(Number(cropper.dataset.aspect)).toBeCloseTo(aspect);
      expect(cropper.dataset.shape).toBe(shape);
      expect(cropper.dataset.image).toBe('blob:preview-1');
      expect(within(dialog).getByRole('slider', { name: 'Zoom' })).toHaveFocus();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar' }));

      await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull());
      expect(mocks.cropImage).toHaveBeenCalledWith('blob:preview-1', mocks.cropArea, output);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
      const label = field === 'icon' ? 'Ícono de Discordia' : 'Banner de Discordia';
      expect(screen.getByRole('img', { name: label })).toHaveAttribute('src', 'blob:preview-2');
      expect(saveButton()).toBeEnabled();
    },
  );

  it('Cancelar (or Escape) closes the cropper without touching the form', async () => {
    renderModal({ ...baseServer, bannerUrl: `${MEDIA}/server_banner/old.png` });
    await nameInput();

    pick('banner', imageFile('image/png'));
    fireEvent.click(within(await cropDialog('banner')).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Recortar banner' })).toBeNull(),
    );

    pick('icon', imageFile('image/png'));
    fireEvent(await cropDialog('icon'), new Event('cancel', { cancelable: true }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Recortar ícono' })).toBeNull(),
    );

    // El modal de ajustes sigue abierto y el formulario, como estaba.
    expect(screen.getByRole('dialog', { name: 'Administrar servidor' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Banner de Discordia' })).toHaveAttribute(
      'src',
      `${MEDIA}/server_banner/old.png`,
    );
    expect(screen.queryByRole('img', { name: 'Ícono de Discordia' })).toBeNull();
    expect(saveButton()).toBeDisabled();
    expect(mocks.cropImage).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-2');
  });

  it('a crop that cannot be processed explains it and keeps the form', async () => {
    mocks.cropImage.mockRejectedValueOnce(new Error('canvas not supported'));
    renderModal();
    await nameInput();

    await pickAndApply('icon', imageFile('image/png'));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No pudimos procesar la imagen. Probá con otra.',
    );
    expect(saveButton()).toBeDisabled();
  });

  it('validates the name like the backend: 1 to 100 characters', async () => {
    const user = userEvent.setup();
    renderModal();
    const input = await nameInput();
    expect(screen.getByText('9/100 caracteres')).toBeVisible();

    await user.clear(input);
    expect(screen.getByRole('alert')).toHaveTextContent('El nombre no puede estar vacío.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(input, { target: { value: 'x'.repeat(101) } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El nombre puede tener hasta 100 caracteres.',
    );
    expect(saveButton()).toBeDisabled();

    fireEvent.change(input, { target: { value: 'x'.repeat(100) } });
    expect(screen.getByText('100/100 caracteres')).toBeVisible();
    expect(saveButton()).toBeEnabled();
  });

  it.each([
    [
      'a 400 for the name length is translated',
      new ApiError('Bad Request', 400, {
        detail: 'name must contain between 1 and 100 characters',
      }),
      'El nombre tiene que tener entre 1 y 100 caracteres.',
    ],
    [
      'a 400 for an icon outside media is translated',
      new ApiError('Bad Request', 400, {
        detail:
          'iconUrl must be a URL from the Discordia media service (http://localhost:9000/discordia-media/...)',
      }),
      'El ícono tiene que subirse desde Discordia. Elegí la imagen de nuevo.',
    ],
    [
      'a 400 for a banner outside media is translated',
      new ApiError('Bad Request', 400, {
        detail:
          'bannerUrl must be a URL from the Discordia media service (https://discordia-api.duckdns.org/discordia-media/...)',
      }),
      'El banner tiene que subirse desde Discordia. Elegí la imagen de nuevo.',
    ],
    [
      'a 400 for an empty body is translated',
      new ApiError('Bad Request', 400, {
        detail: 'body must contain name, iconUrl or bannerUrl and no unknown fields',
      }),
      'No hay cambios para guardar.',
    ],
    [
      'any other 400 gets the generic text',
      new ApiError('Bad Request', 400, { detail: 'invalid JSON body' }),
      'No pudimos guardar los cambios. Revisá los datos e intentá de nuevo.',
    ],
    [
      'a 400 without detail gets the generic text',
      new ApiError('Bad Request', 400, null),
      'No pudimos guardar los cambios. Revisá los datos e intentá de nuevo.',
    ],
    [
      'a 403 says there are no permissions',
      new ApiError('Forbidden', 403, {
        detail: 'only the server owner or an administrator can edit the server',
      }),
      'No tenés permisos para editar este servidor.',
    ],
    [
      'a banner without boost level 2 explains how to unlock it',
      new ApiError('Forbidden', 403, {
        detail: 'custom banners need boost level 2 (15 boosts)',
        code: 'CUSTOM_BANNER_LOCKED',
      }),
      'El banner personalizado se desbloquea cuando el servidor llega al nivel 2 de boosts',
    ],
    [
      'a suspended server says so',
      new ApiError('Forbidden', 403, { detail: 'server is suspended' }),
      'Este servidor está suspendido por el staff de Discordia.',
    ],
  ])('%s and keeps the draft (CA3)', async (_case, error, message) => {
    const user = userEvent.setup();
    mocks.update.mockRejectedValueOnce(error);
    renderModal();
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Borrador');
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    expect(input).toHaveValue('Borrador');
    expect(saveButton()).toBeEnabled();
  });

  it('a 422 from media explains the rules of that image and does not call the PATCH', async () => {
    const user = userEvent.setup();
    mocks.uploadImage.mockRejectedValueOnce(
      new ApiError('Unprocessable', 422, {
        detail: "El archivo supera el máximo de 5 MB permitido para 'server_banner'",
      }),
    );
    renderModal();
    await nameInput();
    await pickAndApply('banner', imageFile('image/png'));
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El banner tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/server_banner/);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.getByRole('img', { name: 'Banner de Discordia' })).toBeVisible();
  });

  it('a network or 5xx error offers Reintentar, and retrying does not upload again', async () => {
    const user = userEvent.setup();
    mocks.uploadImage.mockResolvedValueOnce(`${MEDIA}/server_icon/new.png`);
    mocks.update
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new ApiError('Bad Gateway', 502, null))
      .mockResolvedValueOnce(saved({ iconUrl: `${MEDIA}/server_icon/new.png` }));
    const { onServerSaved } = renderModal();
    await nameInput();
    await pickAndApply('icon', imageFile('image/jpeg'));
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos guardar los cambios. Revisá tu conexión e intentá de nuevo.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    expect(mocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(mocks.update.mock.calls.map(([, input]) => input)).toEqual([
      { iconUrl: `${MEDIA}/server_icon/new.png` },
      { iconUrl: `${MEDIA}/server_icon/new.png` },
      { iconUrl: `${MEDIA}/server_icon/new.png` },
    ]);
    expect(onServerSaved).toHaveBeenCalledTimes(1);
  });

  it('Descartar cambios restores the saved values', async () => {
    const user = userEvent.setup();
    renderModal({ ...baseServer, bannerUrl: `${MEDIA}/server_banner/old.png` });
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Otro');
    await user.click(screen.getByRole('button', { name: 'Quitar banner' }));

    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }));

    expect(input).toHaveValue('Discordia');
    expect(screen.getByRole('img', { name: 'Banner de Discordia' })).toBeVisible();
    expect(saveButton()).toBeDisabled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('blocks a second save while the first one is in flight', async () => {
    const user = userEvent.setup();
    let resolve!: (server: Server) => void;
    mocks.update.mockReturnValueOnce(new Promise<Server>((done) => (resolve = done)));
    renderModal();
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Uno');
    await user.click(saveButton());

    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(input).toBeDisabled();
    resolve(saved({ name: 'Uno' }));
    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
});
