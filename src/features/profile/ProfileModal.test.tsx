import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useState } from 'react';

import { TestPointerEvent } from '../../test/pointerEvents';
import { ProfileModal } from './ProfileModal';

// Las conexiones piden GET /users/connections; tienen su propio test.
vi.mock('./ProfileConnections', () => ({ ProfileConnections: () => null }));

/** Como en la app: un botón (el panel de usuario) abre el perfil en un modal. */
function UserProfileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen((current) => !current)} type="button">
        Tu perfil
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}
import { storeSession, removeStoredSession } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { FriendsContext, PresenceContext } from '@discordia/core';
import type {
  FriendEntry,
  FriendsContextValue,
  PresenceContextValue,
  RegisteredUser,
} from '@discordia/core';

const fakeUser: RegisteredUser = {
  id: 'user-1',
  name: 'Ana Perez',
  email: 'ana@discordia.com',
  role: 'user',
  created_at: '2026-01-01T00:00:00Z',
};

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    useAuth: () => ({
      user: fakeUser,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    }),
  };
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function problemResponse(detail: string, status = 422) {
  return jsonResponse({ type: 'about:blank', title: 'Error', status, detail }, status);
}

describe('UserProfileMenu', () => {
  beforeEach(() => {
    storeSession({
      user: fakeUser,
      access_token: 'fake-access-token',
      refresh_token: 'fake-refresh-token',
      expires_in: 3600,
    });
    global.URL.createObjectURL = vi.fn(() => 'blob:fake-preview');
  });

  afterEach(() => {
    removeStoredSession();
    vi.restoreAllMocks();
  });

  function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
    global.fetch = vi.fn(async (input, init) => handler(input.toString(), init)) as typeof fetch;
  }

  // ---------------------------------------------------------------
  // Visualizacion del perfil propio (US: Visualizacion de perfil propio)
  // ---------------------------------------------------------------

  it('muestra nombre y email en el perfil, incluso antes de que el fetch del perfil resuelva', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));
    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    expect(screen.getByRole('heading', { name: 'Ana Perez' })).toBeInTheDocument();
    expect(screen.getByText('ana@discordia.com')).toBeInTheDocument();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  });

  it('muestra la cantidad de amigos del FriendsProvider', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));
    const friend = (id: string) =>
      ({ user: { id, name: id }, since: '2026-01-01T00:00:00Z' }) as FriendEntry;
    const friends: FriendsContextValue = {
      friends: [friend('f1'), friend('f2'), friend('f3')],
      incoming: [],
      outgoing: [],
      loading: false,
      loadError: false,
      pendingCount: 0,
      relationshipOf: () => 'friends',
      isBusy: () => false,
      sendRequest: vi.fn(),
      accept: vi.fn(),
      remove: vi.fn(),
      reload: vi.fn(),
      onIncomingRequest: () => () => undefined,
    };
    render(
      <FriendsContext.Provider value={friends}>
        <UserProfileMenu />
      </FriendsContext.Provider>,
      { wrapper: MemoryRouter },
    );
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    expect(screen.getByText('Amigos').previousElementSibling).toHaveTextContent('3');
  });

  it('el link "Seguridad" lleva a /settings/security y cierra el popover', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));
    render(
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/app" element={<UserProfileMenu />} />
          <Route path="/settings/security" element={<h1>Seguridad de la cuenta</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    const link = await screen.findByRole('link', { name: 'Seguridad' });
    expect(link).toHaveAttribute('href', '/settings/security');
    await user.click(link);

    expect(
      await screen.findByRole('heading', { name: 'Seguridad de la cuenta' }),
    ).toBeInTheDocument();
  });

  it('al abrir el menu, pide GET /users/me', async () => {
    const user = userEvent.setup();
    mockFetch((url) => {
      expect(url).toContain('/users/me');
      return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
    });

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(global.fetch).toHaveBeenCalled();
  });

  it('muestra la bio si el perfil la tiene', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: 'Amante del pixel art', avatar_url: null }));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(await screen.findByText('Amante del pixel art')).toBeInTheDocument();
  });

  it('NO muestra ninguna seccion de bio si el perfil no tiene una', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByText(/amante/i)).not.toBeInTheDocument();
  });

  it('muestra el avatar real si el perfil tiene avatar_url', async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse({ ...fakeUser, bio: null, avatar_url: 'http://localhost:9000/x/avatar/a.png' }),
    );

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    const images = await screen.findAllByAltText(/avatar de ana perez/i);
    expect(images.some((img) => img.getAttribute('src')?.includes('avatar/a.png'))).toBe(true);
  });

  it('muestra la inicial del nombre si no hay avatar', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));
    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(screen.getByText('A')).toBeInTheDocument();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  });

  it('si GET /users/me falla, la vista no se rompe (se degrada con los datos cacheados)', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ detail: 'boom' }, 500));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.getAllByText('Ana Perez').length).toBeGreaterThan(0);
  });

  it.each(['http', 'network'])(
    'no repite GET /users/me en un bucle ante un error %s',
    async (failure) => {
      const user = userEvent.setup();
      mockFetch(() => {
        if (failure === 'network') throw new TypeError('Failed to fetch');
        return jsonResponse({ detail: 'Servicio no disponible' }, 500);
      });

      const view = render(<UserProfileMenu />, { wrapper: MemoryRouter });
      await user.click(screen.getByRole('button', { name: /tu perfil/i }));
      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
      expect(screen.getAllByText('Ana Perez').length).toBeGreaterThan(0);

      view.rerender(<UserProfileMenu />);
      await user.click(screen.getByRole('button', { name: /tu perfil/i }));
      expect(global.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('muestra la fecha de registro ("registrado en...")', async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse({
        ...fakeUser,
        bio: null,
        avatar_url: null,
        created_at: '2026-01-15T00:00:00Z',
      }),
    );

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(await screen.findByText(/registrado en/i)).toBeInTheDocument();
  });

  it('el modo vista tiene acceso directo a la edicion (boton "Editar perfil")', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(await screen.findByRole('button', { name: /editar perfil/i })).toBeInTheDocument();
  });

  // ---------------------------------------------------------------
  // Edicion de perfil (US: Edicion de perfil)
  // ---------------------------------------------------------------

  async function openEditMode(
    getMeResponse: unknown = { ...fakeUser, bio: null, avatar_url: null },
  ) {
    const user = userEvent.setup();
    mockFetch((url) => {
      if (url.includes('/users/me')) return jsonResponse(getMeResponse);
      throw new Error(`fetch no mockeado para ${url}`);
    });

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    await user.click(await screen.findByRole('button', { name: /editar perfil/i }));
    return user;
  }

  it('el formulario de edicion precarga nombre y bio desde el perfil', async () => {
    await openEditMode({ ...fakeUser, bio: 'Hola', avatar_url: null });

    expect(screen.getByLabelText(/nombre/i)).toHaveValue('Ana Perez');
    expect(screen.getByLabelText(/descripción/i)).toHaveValue('Hola');
  });

  it('el formulario de edicion precarga el estado personalizado (CA1)', async () => {
    await openEditMode({
      ...fakeUser,
      bio: null,
      avatar_url: null,
      custom_status: 'En llamada',
    });

    expect(screen.getByLabelText(/estado personalizado/i)).toHaveValue('En llamada');
  });

  it('el estado personalizado se limita a 64 caracteres', async () => {
    await openEditMode({ ...fakeUser, bio: null, avatar_url: null });

    expect(screen.getByLabelText(/estado personalizado/i)).toHaveAttribute('maxLength', '64');
  });

  it('guardar el estado personalizado lo envia en el PUT /users/me (CA1)', async () => {
    const user = await openEditMode({ ...fakeUser, bio: null, avatar_url: null });

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body.custom_status).toBe('Programando el TP');
          return jsonResponse({
            ...fakeUser,
            bio: null,
            avatar_url: null,
            custom_status: body.custom_status,
          });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.type(screen.getByLabelText(/estado personalizado/i), 'Programando el TP');
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByText('Programando el TP')).toBeInTheDocument();
  });

  it('borrar el estado y guardar lo elimina del perfil (CA3)', async () => {
    const user = await openEditMode({
      ...fakeUser,
      bio: null,
      avatar_url: null,
      custom_status: 'Estado viejo',
    });

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body.custom_status).toBeNull();
          return jsonResponse({
            ...fakeUser,
            bio: null,
            avatar_url: null,
            custom_status: null,
          });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.clear(screen.getByLabelText(/estado personalizado/i));
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^guardar$/i })).not.toBeInTheDocument(),
    );
    expect(screen.queryByText('Estado viejo')).not.toBeInTheDocument();
  });

  it('muestra el estado personalizado en el perfil propio (CA1)', async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse({
        ...fakeUser,
        bio: null,
        avatar_url: null,
        custom_status: 'Escuchando musica',
      }),
    );

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(await screen.findByText('Escuchando musica')).toBeInTheDocument();
  });

  it('muestra el emoji junto al estado en el perfil propio (CA1)', async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse({
        ...fakeUser,
        bio: null,
        avatar_url: null,
        custom_status: 'Escuchando musica',
        custom_status_emoji: '🎧',
      }),
    );

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    expect(await screen.findByText('🎧 Escuchando musica')).toBeInTheDocument();
  });

  it('permite elegir un emoji y lo envía en el PUT /users/me (CA1)', async () => {
    const user = await openEditMode({
      ...fakeUser,
      bio: null,
      avatar_url: null,
      custom_status: null,
      custom_status_emoji: null,
    });

    await user.click(screen.getByRole('button', { name: /elegir emoji para el estado/i }));
    await user.type(await screen.findByLabelText('Buscar emoji'), 'pizza');
    const options = await screen.findAllByRole('option', { name: /pizza/i });
    const emoji = options[0].textContent ?? '';
    expect(emoji).not.toBe('');

    let sentEmoji: string | null = null;
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          sentEmoji = body.custom_status_emoji;
          return jsonResponse({
            ...fakeUser,
            bio: null,
            avatar_url: null,
            custom_status: body.custom_status,
            custom_status_emoji: body.custom_status_emoji,
          });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.click(options[0]);
    expect(screen.queryByRole('dialog', { name: 'Selector de emojis' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cambiar emoji del estado/i })).toHaveTextContent(
      emoji,
    );

    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() => expect(sentEmoji).toBe(emoji));
    expect(await screen.findByText(emoji)).toBeInTheDocument();
  });

  it('permite quitar el emoji sin borrar el texto del estado (CA3)', async () => {
    const user = await openEditMode({
      ...fakeUser,
      bio: null,
      avatar_url: null,
      custom_status: 'Programando',
      custom_status_emoji: '💻',
    });

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body.custom_status_emoji).toBeNull();
          expect(body.custom_status).toBe('Programando');
          return jsonResponse({
            ...fakeUser,
            bio: null,
            avatar_url: null,
            custom_status: body.custom_status,
            custom_status_emoji: body.custom_status_emoji,
          });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.click(screen.getByRole('button', { name: /quitar emoji del estado/i }));
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByText('Programando')).toBeInTheDocument();
    expect(screen.queryByText('💻 Programando')).not.toBeInTheDocument();
  });

  it('no muestra estado personalizado cuando no hay uno (CA2)', async () => {
    const user = userEvent.setup();
    mockFetch(() =>
      jsonResponse({ ...fakeUser, bio: null, avatar_url: null, custom_status: null }),
    );

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(document.querySelector('.user-profile-popover-status')).toBeNull();
  });

  it('guardar solo nombre/bio (sin avatar) llama a PUT /users/me y vuelve a modo vista', async () => {
    const user = await openEditMode();

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body).toEqual({
            name: 'Ana P. editada',
            bio: 'Nueva bio',
            avatar_url: null,
            custom_status: null,
            custom_status_emoji: null,
          });
          return jsonResponse({
            ...fakeUser,
            name: 'Ana P. editada',
            bio: 'Nueva bio',
            avatar_url: null,
            custom_status: null,
            custom_status_emoji: null,
          });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.clear(screen.getByLabelText(/nombre/i));
    await user.type(screen.getByLabelText(/nombre/i), 'Ana P. editada');
    await user.clear(screen.getByLabelText(/descripción/i));
    await user.type(screen.getByLabelText(/descripción/i), 'Nueva bio');
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^guardar$/i })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /editar perfil/i })).toBeInTheDocument();
  });

  it('BUG: guardar el nombre nuevo actualiza el AuthContext (updateUser), para que se refleje sin necesitar logout/login', async () => {
    const updateUserMock = vi.fn();
    vi.doMock('@discordia/core', async (importOriginal) => ({
      ...(await importOriginal<typeof CoreNamespace>()),
      useAuth: () => ({
        user: fakeUser,
        isAuthenticated: true,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: updateUserMock,
      }),
    }));
    vi.resetModules();
    const core = await import('@discordia/core');
    core.configureDiscordia({
      apiUrl: 'http://localhost:3000',
      messagingUrl: 'http://localhost:4030',
      storage: core.createMemoryStorage(),
    });
    core.storeSession({
      user: fakeUser,
      access_token: 'fake-access-token',
      refresh_token: 'fake-refresh-token',
      expires_in: 3600,
    });
    const { ProfileModal: FreshModal } = await import('./ProfileModal');
    const FreshMenu = () => <FreshModal onClose={vi.fn()} />;

    const testUser = userEvent.setup();
    mockFetch((url, init) => {
      if (url.includes('/users/me') && init?.method === 'PUT') {
        const body = JSON.parse(init.body as string);
        return jsonResponse({ ...fakeUser, name: body.name, bio: null, avatar_url: null });
      }
      return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
    });

    render(<FreshMenu />, { wrapper: MemoryRouter });
    await testUser.click(await screen.findByRole('button', { name: /editar perfil/i }));
    await testUser.clear(screen.getByLabelText(/nombre/i));
    await testUser.type(screen.getByLabelText(/nombre/i), 'Nombre Nuevo');
    await testUser.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() => expect(updateUserMock).toHaveBeenCalledWith({ name: 'Nombre Nuevo' }));
  });

  it('cancelar la edicion no llama a PUT /users/me', async () => {
    const user = await openEditMode();
    const fetchSpy = global.fetch as ReturnType<typeof vi.fn>;
    fetchSpy.mockClear();

    await user.click(screen.getByRole('button', { name: /cancelar/i }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /editar perfil/i })).toBeInTheDocument();
  });

  it('el campo nombre es obligatorio (required) -- no se puede vaciar y enviar', async () => {
    await openEditMode();
    const nameInput = screen.getByLabelText(/nombre/i) as HTMLInputElement;
    expect(nameInput).toBeRequired();
  });

  it('si el backend rechaza los datos, muestra el error sin salir de modo edicion', async () => {
    const user = await openEditMode();
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          return problemResponse('La descripcion es demasiado larga');
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/demasiado larga/i);
    expect(screen.getByRole('button', { name: /^guardar$/i })).toBeInTheDocument(); // sigue en edicion
  });

  // ---------------------------------------------------------------
  // Avatar: tipo y tamano (RNF: JPEG/PNG/WebP, hasta 5MB)
  // ---------------------------------------------------------------

  function makeFile(name: string, type: string, sizeBytes: number): File {
    const file = new File([new Uint8Array(sizeBytes)], name, { type });
    return file;
  }

  it('seleccionar un archivo muestra una preview inmediata', async () => {
    await openEditMode();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = makeFile('avatar.png', 'image/png', 1000);

    fireEvent.change(input, { target: { files: [file] } });

    expect(global.URL.createObjectURL).toHaveBeenCalledWith(file);
  });

  it('input de archivo restringe el selector a los formatos permitidos por el RNF', async () => {
    await openEditMode();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    expect(input.accept).toBe('image/png,image/jpeg,image/webp');
  });

  it('avatar valido: presign + subida al bucket + PUT actualizan el avatar mostrado', async () => {
    const user = await openEditMode();
    const file = makeFile('avatar.png', 'image/png', 800_000);

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/media/presign')) {
          const body = JSON.parse(init!.body as string);
          expect(body).toEqual({
            purpose: 'avatar',
            content_type: 'image/png',
            size_bytes: 800_000,
          });
          return jsonResponse({
            upload_url: 'http://localhost:9000/x/avatar/new.png?signed=1',
            public_url: 'http://localhost:9000/x/avatar/new.png',
            object_key: 'avatar/new.png',
            expires_in_seconds: 300,
          });
        }
        if (url.includes('avatar/new.png?signed=1')) {
          expect(init?.method).toBe('PUT');
          return new Response(null, { status: 200 });
        }
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body.avatar_url).toBe('http://localhost:9000/x/avatar/new.png');
          return jsonResponse({ ...fakeUser, bio: null, avatar_url: body.avatar_url });
        }
        return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
      },
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /editar perfil/i })).toBeInTheDocument(),
    );
    const images = screen.getAllByAltText(/avatar de ana perez/i);
    expect(images.some((img) => img.getAttribute('src')?.includes('avatar/new.png'))).toBe(true);
  });

  it('el backend rechaza el TIPO de archivo (ej. GIF) -- muestra error descriptivo, no actualiza el avatar', async () => {
    const user = await openEditMode();
    const file = makeFile('avatar.gif', 'image/gif', 1000);

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.includes('/media/presign')) {
        return problemResponse(
          "Formato no soportado para 'avatar'. Permitidos: image/jpeg, image/png, image/webp",
        );
      }
      return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
    });

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/formato no soportado/i);
  });

  it('el backend rechaza el TAMANO del archivo (>5MB) -- muestra error descriptivo', async () => {
    const user = await openEditMode();
    const file = makeFile('avatar.png', 'image/png', 6 * 1024 * 1024);

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.includes('/media/presign')) {
        return problemResponse("El archivo supera el máximo de 5 MB permitido para 'avatar'");
      }
      return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
    });

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/supera el máximo de 5 mb/i);
  });

  it('si la subida directa al bucket falla (presign OK, PUT al bucket falla), muestra un error', async () => {
    const user = await openEditMode();
    const file = makeFile('avatar.png', 'image/png', 1000);

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.includes('/media/presign')) {
        return jsonResponse({
          upload_url: 'http://localhost:9000/x/avatar/new.png?signed=1',
          public_url: 'http://localhost:9000/x/avatar/new.png',
          object_key: 'avatar/new.png',
          expires_in_seconds: 300,
        });
      }
      if (url.includes('avatar/new.png?signed=1')) {
        return new Response(null, { status: 403 }); // ej: bucket sin policy publica / CORS
      }
      return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
    });

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('boton "quitar avatar" solo aparece si hay un avatar actual', async () => {
    await openEditMode({ ...fakeUser, bio: null, avatar_url: null });
    expect(screen.queryByRole('button', { name: /quitar avatar/i })).not.toBeInTheDocument();
  });

  it('quitar avatar y guardar manda avatar_url: null', async () => {
    const user = await openEditMode({
      ...fakeUser,
      bio: null,
      avatar_url: 'http://localhost:9000/x/avatar/old.png',
    });

    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: string | URL, init?: RequestInit) => {
        const url = input.toString();
        if (url.includes('/users/me') && init?.method === 'PUT') {
          const body = JSON.parse(init.body as string);
          expect(body.avatar_url).toBeNull();
          return jsonResponse({ ...fakeUser, bio: null, avatar_url: null });
        }
        return jsonResponse({
          ...fakeUser,
          bio: null,
          avatar_url: 'http://localhost:9000/x/avatar/old.png',
        });
      },
    );

    await user.click(await screen.findByRole('button', { name: /quitar avatar/i }));
    await user.click(screen.getByRole('button', { name: /^guardar$/i }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /editar perfil/i })).toBeInTheDocument(),
    );
  });

  // ---------------------------------------------------------------
  // Cierre del popover
  // ---------------------------------------------------------------

  it('un clic en el fondo cierra el perfil', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    const dialog = await screen.findByRole('dialog');

    vi.stubGlobal('PointerEvent', TestPointerEvent);
    const outside = { pointerId: 1, button: 0, clientX: -10, clientY: -10 };
    fireEvent.pointerDown(dialog, outside);
    fireEvent.pointerUp(dialog, outside);
    fireEvent.click(dialog, outside);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('la tecla Escape cierra el perfil', async () => {
    const user = userEvent.setup();
    mockFetch(() => jsonResponse({ ...fakeUser, bio: null, avatar_url: null }));

    render(<UserProfileMenu />, { wrapper: MemoryRouter });
    await user.click(screen.getByRole('button', { name: /tu perfil/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('UserProfileMenu: estado manual (CA3)', () => {
  beforeEach(() => {
    storeSession({
      user: fakeUser,
      access_token: 'fake-access-token',
      refresh_token: 'fake-refresh-token',
      expires_in: 3600,
    });
  });

  afterEach(() => {
    removeStoredSession();
  });

  function renderWithPresence(choice: PresenceContextValue['choice'], setChoice = vi.fn()) {
    global.fetch = vi.fn(async () =>
      jsonResponse({ ...fakeUser, bio: null, avatar_url: null }),
    ) as typeof fetch;
    const value: PresenceContextValue = {
      presence: {},
      isConnected: true,
      watch: vi.fn(() => () => undefined),
      choice,
      setChoice,
      reportActivity: vi.fn(),
    };
    render(
      <PresenceContext.Provider value={value}>
        <UserProfileMenu />
      </PresenceContext.Provider>,
      { wrapper: MemoryRouter },
    );
    return setChoice;
  }

  it('elegir No molestar lo aplica a la presencia', async () => {
    const setChoice = renderWithPresence('auto');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tu perfil' }));

    await userEvent.setup().click(screen.getByRole('radio', { name: /No molestar/ }));

    expect(setChoice).toHaveBeenCalledWith('dnd');
  });

  it('marca la elección actual (invisible)', async () => {
    renderWithPresence('invisible');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tu perfil' }));

    expect(screen.getByRole('radio', { name: /Invisible/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /En línea/ })).not.toBeChecked();
  });
});
