import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { ApiError, AuthContext, FriendsContext } from '@discordia/core';
import type {
  AuthContextValue,
  FriendEntry,
  FriendRelationship,
  FriendsContextValue,
  PublicUser,
} from '@discordia/core';

import { ToastProvider } from '../../state/ToastProvider';
import { FriendActions } from './FriendActions';
import { FriendRequestNotices } from './FriendRequestNotices';
import { FriendsPanel } from './FriendsPanel';

// US Amigos (web): vista de Amigos, acciones por usuario y aviso de solicitud.

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BETO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CARO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const person = (id: string, name: string): PublicUser => ({ id, name, avatar_url: null });
const entry = (id: string, name: string): FriendEntry => ({
  user: person(id, name),
  since: '2026-11-22T12:00:00.000Z',
});

const auth: AuthContextValue = {
  user: { id: ME, name: 'Ana', email: 'ana@test.local', role: 'user', created_at: '2026-01-01' },
  accessToken: 'token',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};

const friendsValue = (overrides: Partial<FriendsContextValue> = {}): FriendsContextValue => {
  const base: FriendsContextValue = {
    friends: [],
    incoming: [],
    outgoing: [],
    loading: false,
    loadError: false,
    pendingCount: 0,
    relationshipOf: () => 'none',
    isBusy: () => false,
    sendRequest: vi.fn(async () => ({ user: person(BETO, 'Beto'), status: 'outgoing' as const })),
    accept: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    reload: vi.fn(),
    onIncomingRequest: () => () => undefined,
  };
  const value = { ...base, ...overrides };
  return { ...value, pendingCount: overrides.pendingCount ?? value.incoming.length };
};

const renderWith = (value: FriendsContextValue, ui: ReactNode, path = '/friends') =>
  render(
    <AuthContext.Provider value={auth}>
      <FriendsContext.Provider value={value}>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={ui} path="/friends" />
              <Route element={<p>chat nuevo</p>} path="/messages/new/:recipientId" />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </FriendsContext.Provider>
    </AuthContext.Provider>,
  );

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

describe('FriendsPanel', () => {
  it('opens on Pendientes when there are incoming requests and accepts one', async () => {
    const user = userEvent.setup();
    const value = friendsValue({ incoming: [entry(BETO, 'Beto')] });
    renderWith(value, <FriendsPanel />);

    expect(screen.getByRole('tab', { name: /Pendientes/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Recibidas — 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aceptar la solicitud de Beto' }));

    expect(value.accept).toHaveBeenCalledWith(BETO);
    expect(await screen.findByText('Ahora vos y Beto son amigos.')).toBeInTheDocument();
  });

  it('cancels an outgoing request', async () => {
    const user = userEvent.setup();
    const value = friendsValue({ outgoing: [entry(CARO, 'Caro')] });
    renderWith(value, <FriendsPanel />);

    await user.click(screen.getByRole('tab', { name: /Pendientes/ }));
    await user.click(screen.getByRole('button', { name: 'Cancelar la solicitud a Caro' }));
    expect(value.remove).toHaveBeenCalledWith(CARO);
  });

  it('lists all friends, opens a DM and removes one after confirming', async () => {
    const user = userEvent.setup();
    const value = friendsValue({ friends: [entry(BETO, 'Beto'), entry(CARO, 'Caro')] });
    renderWith(value, <FriendsPanel />);

    // Sin presencia todos figuran desconectados: "En línea" queda vacío.
    expect(screen.getByText('Nadie en línea')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Todos' }));
    expect(screen.getByText('Todos los amigos — 2')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'car');
    expect(screen.queryByText('Beto')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Eliminar a Caro de tus amigos' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar amigo' }));
    expect(value.remove).toHaveBeenCalledWith(CARO);

    await user.click(screen.getByRole('button', { name: 'Mandar MD a Caro' }));
    expect(screen.getByText('chat nuevo')).toBeInTheDocument();
  });

  it('sends a request by username and shows the API error by code', async () => {
    const user = userEvent.setup();
    const sendRequest = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('x', 404, { code: 'user_not_found' }))
      .mockResolvedValueOnce({ user: person(BETO, 'Beto'), status: 'outgoing' });
    renderWith(friendsValue({ sendRequest }), <FriendsPanel />);

    await user.click(screen.getByRole('tab', { name: 'Agregar amigo' }));
    const input = screen.getByRole('textbox', { name: 'Nombre de usuario' });
    const submit = screen.getByRole('button', { name: 'Enviar solicitud' });
    expect(submit).toBeDisabled();

    await user.type(input, 'nadie');
    await user.click(submit);
    expect(sendRequest).toHaveBeenLastCalledWith({ username: 'nadie' });
    expect(await screen.findByText(/No encontramos a nadie/)).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, '  beto ');
    await user.click(submit);
    expect(sendRequest).toHaveBeenLastCalledWith({ username: 'beto' });
    expect(
      await screen.findByText('Le enviaste una solicitud de amistad a Beto.'),
    ).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('a crossed request says they are friends now', async () => {
    const user = userEvent.setup();
    const sendRequest = vi.fn(async () => ({
      user: person(BETO, 'Beto'),
      status: 'friends' as const,
    }));
    renderWith(friendsValue({ sendRequest }), <FriendsPanel />);

    await user.click(screen.getByRole('tab', { name: 'Agregar amigo' }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre de usuario' }), 'Beto');
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText(/ya te había enviado una solicitud/)).toBeInTheDocument();
  });
});

describe('FriendActions', () => {
  const states: Array<[FriendRelationship, string[]]> = [
    ['none', ['Agregar amigo']],
    ['outgoing', ['Solicitud enviada · Cancelar']],
    ['incoming', ['Aceptar solicitud', 'Rechazar']],
    ['friends', ['Eliminar amigo']],
  ];
  it.each(states)('shows the right buttons for %s', (relationship, labels) => {
    renderWith(
      friendsValue({ relationshipOf: () => relationship }),
      <FriendActions userId={BETO} userName="Beto" />,
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(labels);
  });

  it('renders nothing for myself or for a bot', () => {
    renderWith(
      friendsValue(),
      <>
        <FriendActions userId={ME.toUpperCase()} userName="Yo" />
        <FriendActions isBot userId={BETO} userName="Bot" />
      </>,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('sends by id and shows the blocked error as a toast', async () => {
    const user = userEvent.setup();
    const sendRequest = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('x', 403, { code: 'friend_request_blocked' }));
    renderWith(friendsValue({ sendRequest }), <FriendActions userId={BETO} userName="Beto" />);

    await user.click(screen.getByRole('button', { name: 'Agregar amigo' }));
    expect(sendRequest).toHaveBeenCalledWith({ userId: BETO });
    expect(
      await screen.findByText('No podés enviarle una solicitud de amistad a este usuario.'),
    ).toBeInTheDocument();
  });

  it('menu variant offers accept and decline, and closes the menu first', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const value = friendsValue({ relationshipOf: () => 'incoming' });
    renderWith(
      value,
      <div role="menu">
        <FriendActions onSelect={onSelect} userId={BETO} userName="Beto" variant="menu" />
      </div>,
    );

    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Aceptar solicitud de amistad',
      'Rechazar solicitud de amistad',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Aceptar solicitud de amistad' }));
    expect(onSelect).toHaveBeenCalled();
    expect(value.accept).toHaveBeenCalledWith(BETO);
  });

  it('menu variant does not offer removing a friend (it needs a confirmation)', () => {
    renderWith(
      friendsValue({ relationshipOf: () => 'friends' }),
      <div role="menu">
        <FriendActions userId={BETO} userName="Beto" variant="menu" />
      </div>,
    );
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
  });
});

describe('FriendRequestNotices', () => {
  it('shows a toast for a new incoming request with a link to the friends view', async () => {
    const user = userEvent.setup();
    let announce!: (user: PublicUser) => void;
    const value = friendsValue({
      onIncomingRequest: (listener) => {
        announce = listener;
        return () => undefined;
      },
    });
    render(
      <AuthContext.Provider value={auth}>
        <FriendsContext.Provider value={value}>
          <ToastProvider>
            <MemoryRouter initialEntries={['/messages']}>
              <FriendRequestNotices />
              <Routes>
                <Route element={<p>bandeja</p>} path="/messages" />
                <Route element={<p>vista de amigos</p>} path="/friends" />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </FriendsContext.Provider>
      </AuthContext.Provider>,
    );

    await waitFor(() => expect(announce).toBeTypeOf('function'));
    announce(person(BETO, 'Beto'));
    expect(await screen.findByText('Beto te envió una solicitud de amistad.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver' }));
    expect(screen.getByText('vista de amigos')).toBeInTheDocument();
  });
});
