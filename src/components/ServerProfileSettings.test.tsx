import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type { DefaultPermissions, Server, ServerSummary } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { ServerSettingsModal } from './ServerSettingsModal';

const mocks = vi.hoisted(() => ({
  getDefaultPermissions: vi.fn(),
  update: vi.fn(),
  uploadImage: vi.fn(),
}));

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

const renderModal = (server: ServerSummary = baseServer, canManage = true) => {
  mocks.getDefaultPermissions.mockResolvedValue(permissions(canManage));
  const onServerSaved = vi.fn();
  render(
    <ServerSettingsModal
      isOwner
      onClose={vi.fn()}
      onOpenOwnershipTransfers={vi.fn()}
      onServerSaved={onServerSaved}
      server={server}
    />,
  );
  return { onServerSaved };
};

const nameInput = () => screen.findByRole('textbox', { name: 'Nombre del servidor' });
const saveButton = () => screen.getByRole('button', { name: 'Guardar cambios' });

beforeEach(() => {
  mocks.getDefaultPermissions.mockReset();
  mocks.update.mockReset();
  mocks.uploadImage.mockReset();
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
    const icon = imageFile('image/png', 2048, 'icon');
    const banner = imageFile('image/webp', 4096, 'banner');
    pick('icon', icon);
    pick('banner', banner);
    expect(screen.getByRole('img', { name: 'Ícono de Nuevo nombre' })).toHaveAttribute(
      'src',
      'blob:preview-1',
    );
    expect(screen.getByRole('img', { name: 'Banner de Nuevo nombre' })).toHaveAttribute(
      'src',
      'blob:preview-2',
    );
    await user.click(saveButton());

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    expect(mocks.uploadImage.mock.calls).toEqual([
      ['server_icon', { contentType: 'image/png', sizeBytes: 2048 }, icon],
      ['server_banner', { contentType: 'image/webp', sizeBytes: 4096 }, banner],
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

  it('rejects a wrong format or a file over 5 MB before uploading, with its own message', async () => {
    renderModal();
    await nameInput();

    pick('icon', imageFile('image/gif'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El ícono tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    pick('banner', imageFile('image/png', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El banner tiene que ser una imagen JPEG, PNG o WebP de hasta 5 MB.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/server_(icon|banner)/);
    expect(saveButton()).toBeDisabled();
    expect(mocks.uploadImage).not.toHaveBeenCalled();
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
    pick('banner', imageFile('image/png'));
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
    pick('icon', imageFile('image/jpeg'));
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
