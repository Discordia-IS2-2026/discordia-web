import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import { ApiError } from '../api/client';
import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from '../realtime/UnreadProvider';
import type { NotificationsSocket } from '../realtime/notificationsSocket';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { FriendsList, FriendEntry } from '../types/friends';
import type { PublicUser } from '../types/user';
import { friendErrorMessage } from './friendErrors';
import { FriendsProvider, useFriends } from './FriendsProvider';
import type { FriendsContextValue, FriendsProviderProps } from './FriendsProvider';

// US Amigos: FriendsProvider carga la lista, la refresca con friend.updated del
// socket de notificaciones y avisa las solicitudes nuevas.

const me: RegisteredUser = {
  id: 'me',
  name: 'Me',
  email: 'me@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

const person = (id: string, name = id): PublicUser => ({ id, name, avatar_url: null });
const entry = (id: string, name = id): FriendEntry => ({
  user: person(id, name),
  since: '2026-11-22T12:00:00.000Z',
});
const list = (partial: Partial<FriendsList> = {}): FriendsList => ({
  friends: [],
  incoming: [],
  outgoing: [],
  ...partial,
});

class FakeSocket {
  handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  active = true;
  on(event: string, handler: (...args: unknown[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }
  off(event: string, handler: (...args: unknown[]) => void) {
    this.handlers.get(event)?.delete(handler);
    return this;
  }
  connect() {
    return this;
  }
  disconnect() {
    this.active = false;
    return this;
  }
  emit(event: string, payload?: unknown) {
    act(() => {
      this.handlers.get(event)?.forEach((handler) => handler(payload));
    });
  }
}

const authValue = (): AuthContextValue => ({
  user: me,
  accessToken: 'token-1',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
});

type FriendsApi = NonNullable<FriendsProviderProps['api']>;

let friends: FriendsContextValue;
function Probe() {
  friends = useFriends();
  return (
    <div>
      <span data-testid="loading">{String(friends.loading)}</span>
      <span data-testid="friends">{friends.friends.map((e) => e.user.name).join(',')}</span>
      <span data-testid="incoming">{friends.incoming.map((e) => e.user.name).join(',')}</span>
      <span data-testid="outgoing">{friends.outgoing.map((e) => e.user.name).join(',')}</span>
      <span data-testid="pending">{friends.pendingCount}</span>
    </div>
  );
}

function setup(responses: FriendsList[]) {
  const sockets: FakeSocket[] = [];
  const createSocket = vi.fn(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as NotificationsSocket;
  });
  const unreadApi = {
    list: vi.fn(async () => ({ servers: [] })),
    ack: vi.fn(async () => undefined),
    ackAll: vi.fn(async () => undefined),
    ackDirect: vi.fn(async () => undefined),
  };
  let last = list();
  const api = {
    list: vi.fn<FriendsApi['list']>(async () => {
      last = responses.shift() ?? last;
      return last;
    }),
    sendRequest: vi.fn<FriendsApi['sendRequest']>(async () => ({
      user: person('beto'),
      status: 'outgoing' as const,
    })),
    accept: vi.fn<FriendsApi['accept']>(async () => ({
      user: person('beto'),
      status: 'friends' as const,
    })),
    remove: vi.fn<FriendsApi['remove']>(async () => undefined),
  } satisfies FriendsApi;
  const Wrapper = ({ children }: PropsWithChildren) => (
    <AuthContext.Provider value={authValue()}>
      <UnreadProvider api={unreadApi} createSocket={createSocket} isVisible={() => true}>
        <FriendsProvider api={api}>{children}</FriendsProvider>
      </UnreadProvider>
    </AuthContext.Provider>
  );
  render(<Probe />, { wrapper: Wrapper });
  return { sockets, api };
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe('FriendsProvider', () => {
  beforeEach(() => {
    storeSession({ user: me, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    removeStoredSession();
    vi.restoreAllMocks();
  });

  it('loads the three lists and derives the relationship of each user', async () => {
    setup([
      list({ friends: [entry('ana')], incoming: [entry('beto')], outgoing: [entry('caro')] }),
    ]);

    await waitFor(() => expect(text('loading')).toBe('false'));
    expect(text('friends')).toBe('ana');
    expect(text('pending')).toBe('1');
    expect(friends.relationshipOf('ANA')).toBe('friends');
    expect(friends.relationshipOf('beto')).toBe('incoming');
    expect(friends.relationshipOf('caro')).toBe('outgoing');
    expect(friends.relationshipOf('nadie')).toBe('none');
  });

  it('reloads on friend.updated and announces new incoming requests with the profile', async () => {
    const { sockets, api } = setup([list(), list({ incoming: [entry('beto', 'Beto')] })]);
    await waitFor(() => expect(text('loading')).toBe('false'));
    const announced: PublicUser[] = [];
    act(() => {
      friends.onIncomingRequest((user) => announced.push(user));
    });
    const calls = api.list.mock.calls.length;

    sockets[0]!.emit('friend.updated', {
      kind: 'request_received',
      userId: 'beto',
      at: '2026-11-22T12:00:00.000Z',
    });

    await waitFor(() => expect(text('incoming')).toBe('Beto'));
    expect(api.list.mock.calls.length).toBe(calls + 1);
    expect(announced.map((user) => user.name)).toEqual(['Beto']);
  });

  it('does not announce other kinds nor malformed events', async () => {
    const { sockets, api } = setup([list(), list({ friends: [entry('beto')] })]);
    await waitFor(() => expect(text('loading')).toBe('false'));
    const announced: PublicUser[] = [];
    act(() => {
      friends.onIncomingRequest((user) => announced.push(user));
    });
    const calls = api.list.mock.calls.length;

    sockets[0]!.emit('friend.updated', { kind: 'unknown', userId: 'beto', at: 'x' });
    sockets[0]!.emit('friend.updated', { kind: 'removed' });
    expect(api.list.mock.calls.length).toBe(calls);

    sockets[0]!.emit('friend.updated', { kind: 'request_accepted', userId: 'beto', at: 'x' });
    await waitFor(() => expect(text('friends')).toBe('beto'));
    expect(announced).toEqual([]);
  });

  it('reloads after every action and marks the user as busy meanwhile', async () => {
    const { api } = setup([list(), list({ outgoing: [entry('beto')] })]);
    await waitFor(() => expect(text('loading')).toBe('false'));
    let release!: () => void;
    api.remove.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));

    await act(() => friends.sendRequest({ userId: 'beto' }));
    expect(api.sendRequest).toHaveBeenCalledWith({ userId: 'beto' });
    await waitFor(() => expect(text('outgoing')).toBe('beto'));

    let removal!: Promise<void>;
    act(() => {
      removal = friends.remove('beto');
    });
    expect(friends.isBusy('BETO')).toBe(true);
    await act(async () => {
      release();
      await removal;
    });
    expect(friends.isBusy('beto')).toBe(false);
  });

  it('propagates action errors to the caller', async () => {
    const { api } = setup([list()]);
    await waitFor(() => expect(text('loading')).toBe('false'));
    const error = new ApiError('blocked', 403, { code: 'friend_request_blocked' });
    api.sendRequest.mockRejectedValueOnce(error);

    await expect(act(() => friends.sendRequest({ username: 'beto' }))).rejects.toBe(error);
  });

  it('keeps the previous data when a reload fails', async () => {
    const { sockets, api } = setup([list({ friends: [entry('ana')] })]);
    await waitFor(() => expect(text('friends')).toBe('ana'));
    api.list.mockRejectedValueOnce(new Error('down'));

    sockets[0]!.emit('friend.updated', { kind: 'removed', userId: 'ana', at: 'x' });

    await waitFor(() => expect(friends.loadError).toBe(true));
    expect(text('friends')).toBe('ana');
  });
});

describe('friendErrorMessage', () => {
  it.each([
    ['user_not_found', 404, 'No encontramos a nadie'],
    ['cannot_friend_self', 400, 'agregarte a vos mismo'],
    ['cannot_friend_bot', 400, 'bots'],
    ['already_friends', 409, 'Ya son amigos'],
    ['friend_request_blocked', 403, 'No podés enviarle'],
    ['too_many_pending_requests', 429, 'demasiadas solicitudes'],
    ['block_check_unavailable', 503, 'Probá de nuevo'],
  ])('maps %s', (code, status, expected) => {
    expect(friendErrorMessage(new ApiError('x', status, { code }))).toContain(expected);
  });

  it('never shows raw API text', () => {
    expect(friendErrorMessage(new ApiError('x', 500, { detail: 'stack trace' }), 'fallback')).toBe(
      'fallback',
    );
    expect(friendErrorMessage(new Error('boom'), 'fallback')).toBe('fallback');
    expect(friendErrorMessage(new ApiError('x', 400, { detail: 'value_error' }))).toContain(
      'nombre de usuario válido',
    );
  });
});
