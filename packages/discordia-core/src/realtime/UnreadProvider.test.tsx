import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from './UnreadProvider';
import { useUnread } from './useUnread';
import { useMembershipEvents } from './useMembershipEvents';
import type { MembershipEventListeners } from './MembershipEventsContext';
import type { NotificationsSocket } from './notificationsSocket';
import type { UnreadProviderProps } from './UnreadProvider';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { ReadStatesResponse } from '../types/readState';

const user: RegisteredUser = {
  id: 'me',
  name: 'Me',
  email: 'me@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

const at = (minute: number) => new Date(Date.UTC(2026, 9, 5, 12, minute)).toISOString();

/** Socket.IO falso: registra handlers y deja emitir eventos del servidor. */
class FakeSocket {
  handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  active = true;
  disconnected = false;
  constructor(public token: string) {}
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
    this.disconnected = true;
    this.active = false;
    return this;
  }
  emit(event: string, payload?: unknown) {
    act(() => {
      this.handlers.get(event)?.forEach((handler) => handler(payload));
    });
  }
}

function setup(responses: ReadStatesResponse[] = [{ servers: [] }]) {
  const sockets: FakeSocket[] = [];
  const createSocket = vi.fn((token: string) => {
    const socket = new FakeSocket(token);
    sockets.push(socket);
    return socket as unknown as NotificationsSocket;
  });
  const list = vi.fn(async () => responses.shift() ?? { servers: [] });
  const ack = vi.fn(async () => undefined);
  const ackAll = vi.fn(async () => undefined);
  const api: NonNullable<UnreadProviderProps['api']> = { list, ack, ackAll };
  return { sockets, createSocket, api, list, ack, ackAll };
}

let auth: Pick<AuthContextValue, 'user' | 'accessToken'>;

function Probe() {
  const unread = useUnread();
  return (
    <div>
      <span data-testid="servers">{[...unread.unreadServerIds].sort().join(',')}</span>
      <span data-testid="channels">
        {unread.unreadByServer
          .flatMap((server) => server.channels.map((c) => c.channelId))
          .join(',')}
      </span>
      <button onClick={() => unread.markChannelRead('c1', 'msg-c1')} type="button">
        read c1
      </button>
      <button onClick={() => void unread.markAllRead().catch(() => undefined)} type="button">
        read all
      </button>
      <button onClick={() => unread.setActiveChannel('c2')} type="button">
        open c2
      </button>
    </div>
  );
}

function renderProvider(props: Omit<UnreadProviderProps, 'children'>) {
  const Wrapper = ({ children }: PropsWithChildren) => (
    <AuthContext.Provider
      value={{
        ...auth,
        isAuthenticated: auth.user !== null,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      <UnreadProvider {...props}>{children}</UnreadProvider>
    </AuthContext.Provider>
  );
  return render(<Probe />, { wrapper: Wrapper });
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

const unreadResponse: ReadStatesResponse = {
  servers: [
    {
      serverId: 's1',
      channels: [{ channelId: 'c1', lastMessageId: 'msg-c1', lastMessageAt: at(1) }],
    },
  ],
};

describe('UnreadProvider', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    auth = { user, accessToken: 'token-1' };
    storeSession({ user, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    removeStoredSession();
    warn.mockRestore();
  });

  it('loads GET /read-states on mount and opens the socket with the current token', async () => {
    const { api, createSocket, sockets } = setup([unreadResponse]);
    renderProvider({ api, createSocket });

    await waitFor(() => expect(text('channels')).toBe('c1'));
    expect(text('servers')).toBe('s1');
    expect(createSocket).toHaveBeenCalledWith('token-1');
    expect(sockets).toHaveLength(1);
  });

  it('applies channel.activity and read_state.updated from the socket', async () => {
    const { api, createSocket, sockets } = setup();
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    sockets[0]!.emit('channel.activity', {
      serverId: 's2',
      channelId: 'c9',
      lastMessageId: 'm9',
      lastMessageAt: at(9),
      authorId: 'someone',
    });
    expect(text('channels')).toBe('c9');

    // Propio: ignorado.
    sockets[0]!.emit('channel.activity', {
      serverId: 's2',
      channelId: 'c8',
      lastMessageId: 'm8',
      lastMessageAt: at(8),
      authorId: 'me',
    });
    expect(text('channels')).toBe('c9');

    sockets[0]!.emit('read_state.updated', { channelId: 'c9', lastReadAt: at(9) });
    expect(text('channels')).toBe('');
  });

  it('ignores activity of the open channel while visible', async () => {
    const { api, createSocket, sockets } = setup();
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    act(() => screen.getByText('open c2').click());
    sockets[0]!.emit('channel.activity', {
      serverId: 's1',
      channelId: 'c2',
      lastMessageId: 'm2',
      lastMessageAt: at(2),
      authorId: 'someone',
    });

    expect(text('channels')).toBe('');
  });

  it('refetches GET /read-states on every (re)connection', async () => {
    const { api, createSocket, sockets, list } = setup([
      { servers: [] },
      { servers: [] },
      unreadResponse,
    ]);
    renderProvider({ api, createSocket });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));

    sockets[0]!.emit('connect');
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));

    // Reconexión: recupera lo que se perdió mientras estaba caído.
    sockets[0]!.emit('disconnect');
    sockets[0]!.emit('connect');
    await waitFor(() => expect(text('channels')).toBe('c1'));
    expect(list).toHaveBeenCalledTimes(3);
  });

  it('acks optimistically and a GET answered after the ack does not mark it again', async () => {
    let answerStaleGet: (value: ReadStatesResponse) => void = () => undefined;
    const { api, createSocket, sockets, ack, list } = setup([unreadResponse]);
    renderProvider({ api, createSocket });
    await waitFor(() => expect(text('channels')).toBe('c1'));

    // Un GET sale (reconexión) y queda colgado hasta después del ack.
    list.mockImplementationOnce(
      () => new Promise<ReadStatesResponse>((resolve) => (answerStaleGet = resolve)),
    );
    sockets[0]!.emit('connect');

    act(() => screen.getByText('read c1').click());
    expect(text('channels')).toBe('');
    expect(ack).toHaveBeenCalledWith('c1', 'msg-c1');

    // Mismo lastMessageId: no repite el ack.
    act(() => screen.getByText('read c1').click());
    expect(ack).toHaveBeenCalledTimes(1);

    await act(async () => answerStaleGet(unreadResponse));
    expect(text('channels')).toBe('');
  });

  it('marks everything read optimistically', async () => {
    const { api, createSocket, ackAll } = setup([unreadResponse]);
    renderProvider({ api, createSocket });
    await waitFor(() => expect(text('channels')).toBe('c1'));

    act(() => screen.getByText('read all').click());

    expect(text('channels')).toBe('');
    expect(ackAll).toHaveBeenCalledTimes(1);
  });

  it('a failed ack is logged and the next GET shows the channel again', async () => {
    const { api, createSocket, ack } = setup([unreadResponse, unreadResponse]);
    ack.mockRejectedValueOnce(new Error('network down'));
    renderProvider({ api, createSocket });
    await waitFor(() => expect(text('channels')).toBe('c1'));

    act(() => screen.getByText('read c1').click());

    await waitFor(() => expect(text('channels')).toBe('c1'));
    expect(warn).toHaveBeenCalledWith(
      '[unread] could not mark the channel as read',
      expect.any(Error),
    );
  });

  it('keeps working without indicators when the GET fails', async () => {
    const { api, createSocket, list } = setup();
    list.mockRejectedValueOnce(new Error('503'));
    renderProvider({ api, createSocket });

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith('[unread] could not load read states', expect.any(Error)),
    );
    expect(text('channels')).toBe('');
  });

  it('recreates the socket when the token changes and closes it on logout', async () => {
    const { api, createSocket, sockets } = setup();
    const { rerender } = renderProvider({ api, createSocket });
    await waitFor(() => expect(sockets).toHaveLength(1));

    auth = { user, accessToken: 'token-2' };
    storeSession({ user, access_token: 'token-2', refresh_token: 'r', expires_in: 3600 });
    rerender(<Probe />);
    await waitFor(() => expect(sockets).toHaveLength(2));
    expect(sockets[0]!.disconnected).toBe(true);
    expect(sockets[1]!.token).toBe('token-2');

    auth = { user: null, accessToken: null };
    rerender(<Probe />);
    expect(sockets[1]!.disconnected).toBe(true);
    expect(sockets).toHaveLength(2);
  });

  it('closes the socket on unmount', async () => {
    const { api, createSocket, sockets } = setup();
    const { unmount } = renderProvider({ api, createSocket });
    await waitFor(() => expect(sockets).toHaveLength(1));

    unmount();

    expect(sockets[0]!.disconnected).toBe(true);
  });

  it('retries with a new socket when the server rejects the handshake', async () => {
    vi.useFakeTimers();
    try {
      const { api, createSocket, sockets } = setup();
      renderProvider({ api, createSocket });
      expect(sockets).toHaveLength(1);

      sockets[0]!.active = false;
      sockets[0]!.emit('connect_error', new Error('access token has been revoked'));
      expect(warn).toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(5_000));
      expect(sockets).toHaveLength(2);
      expect(sockets[0]!.disconnected).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  describe('membership events', () => {
    function MembershipProbe({ listeners }: { listeners: MembershipEventListeners }) {
      useMembershipEvents(listeners);
      return null;
    }

    function renderWithMembership(
      props: Omit<UnreadProviderProps, 'children'>,
      listeners: MembershipEventListeners,
    ) {
      const wrapper = ({ children }: PropsWithChildren) => (
        <AuthContext.Provider
          value={{
            ...auth,
            isAuthenticated: auth.user !== null,
            login: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <UnreadProvider {...props}>{children}</UnreadProvider>
        </AuthContext.Provider>
      );
      return render(
        <>
          <Probe />
          <MembershipProbe listeners={listeners} />
        </>,
        { wrapper },
      );
    }

    it('membership.revoked notifies, drops the server unread and refetches', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse, { servers: [] }]);
      const onRevoked = vi.fn();
      renderWithMembership({ api, createSocket }, { onRevoked });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      const event = { serverId: 's1', reason: 'BANNED', revokedAt: at(5) };
      sockets[0]!.emit('membership.revoked', event);

      expect(onRevoked).toHaveBeenCalledWith(event);
      expect(text('servers')).toBe('');
      await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    });

    it('server.suspended notifies, drops the server unread and refetches', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse, { servers: [] }]);
      const onServerSuspended = vi.fn();
      renderWithMembership({ api, createSocket }, { onServerSuspended });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      sockets[0]!.emit('server.suspended', { serverId: 's1' });
      sockets[0]!.emit('server.suspended', {});

      expect(onServerSuspended).toHaveBeenCalledTimes(1);
      expect(onServerSuspended).toHaveBeenCalledWith({ serverId: 's1' });
      expect(text('servers')).toBe('');
      await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    });

    it('server.reactivated notifies and refetches to bring its unread back', async () => {
      const { api, createSocket, sockets, list } = setup([{ servers: [] }, unreadResponse]);
      const onServerReactivated = vi.fn();
      renderWithMembership({ api, createSocket }, { onServerReactivated });
      await waitFor(() => expect(list).toHaveBeenCalledTimes(1));

      sockets[0]!.emit('server.reactivated', { serverId: 's1' });

      expect(onServerReactivated).toHaveBeenCalledWith({ serverId: 's1' });
      await waitFor(() => expect(text('servers')).toBe('s1'));
    });

    it('member.removed notifies without touching the unread state', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse]);
      const onMemberRemoved = vi.fn();
      renderWithMembership({ api, createSocket }, { onMemberRemoved });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      const event = { serverId: 's1', userId: 'other-user', reason: 'BANNED' };
      sockets[0]!.emit('member.removed', event);

      expect(onMemberRemoved).toHaveBeenCalledWith(event);
      expect(text('servers')).toBe('s1');
      expect(list).toHaveBeenCalledTimes(1);
    });

    it('member.added notifies without touching the unread state', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse]);
      const onMemberAdded = vi.fn();
      renderWithMembership({ api, createSocket }, { onMemberAdded });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      const event = { serverId: 's1', userId: 'new-member' };
      sockets[0]!.emit('member.added', event);
      sockets[0]!.emit('member.added', { userId: 'missing-server' });

      expect(onMemberAdded).toHaveBeenCalledTimes(1);
      expect(onMemberAdded).toHaveBeenCalledWith(event);
      expect(text('servers')).toBe('s1');
      expect(list).toHaveBeenCalledTimes(1);
    });

    it('ignores malformed events and keeps notifying when a listener throws', async () => {
      const { api, createSocket, sockets } = setup();
      const onRevoked = vi.fn();
      const failing = () => {
        throw new Error('listener bug');
      };
      const wrapper = ({ children }: PropsWithChildren) => (
        <AuthContext.Provider
          value={{
            ...auth,
            isAuthenticated: true,
            login: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <UnreadProvider api={api} createSocket={createSocket}>
            {children}
          </UnreadProvider>
        </AuthContext.Provider>
      );
      render(
        <>
          <MembershipProbe listeners={{ onRevoked: failing }} />
          <MembershipProbe listeners={{ onRevoked }} />
        </>,
        { wrapper },
      );
      await waitFor(() => expect(sockets).toHaveLength(1));

      sockets[0]!.emit('membership.revoked', { reason: 'BANNED' });
      expect(onRevoked).not.toHaveBeenCalled();

      sockets[0]!.emit('membership.revoked', { serverId: 's1', reason: 'LEFT', revokedAt: at(1) });
      expect(onRevoked).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        '[unread] membership event listener failed',
        expect.any(Error),
      );
    });

    it('stops notifying a listener after it unmounts', async () => {
      const { api, createSocket, sockets } = setup();
      const onMemberRemoved = vi.fn();
      const view = renderWithMembership({ api, createSocket }, { onMemberRemoved });
      await waitFor(() => expect(sockets).toHaveLength(1));
      const socket = sockets[0]!;

      view.unmount();
      socket.emit('member.removed', { serverId: 's1', userId: 'u', reason: 'LEFT' });

      expect(onMemberRemoved).not.toHaveBeenCalled();
    });
  });
});
