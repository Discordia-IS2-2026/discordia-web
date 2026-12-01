import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import type { PropsWithChildren } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { RESUME_REFRESH_MIN_INTERVAL_MS, UnreadProvider } from './UnreadProvider';
import { useUnread } from './useUnread';
import { useMembershipEvents } from './useMembershipEvents';
import { usePlatformStatusUpdates } from './usePlatformStatusUpdates';
import { useServerUpdates } from '../servers/serverUpdates';
import { subscribeChannelAccessChanges } from '../servers/channelAccessChanges';
import type { MembershipEventListeners } from './MembershipEventsContext';
import type { NotificationsSocket } from './notificationsSocket';
import type { UnreadProviderProps } from './UnreadProvider';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { ReadStatesResponse } from '../types/readState';
import type { ServerSummary } from '../types/server';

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
  const ackDirect = vi.fn(async () => undefined);
  const api: NonNullable<UnreadProviderProps['api']> = { list, ack, ackAll, ackDirect };
  return { sockets, createSocket, api, list, ack, ackAll, ackDirect };
}

let auth: Pick<AuthContextValue, 'user' | 'accessToken'>;

// Encodes at(1), matching the snapshot used by full-conversation ack tests.
const DM_ID = '6e28a600-c0b4-11f1-8de9-0242ac120002';

const dmActivity = (conversationId: string, messageId: string, minute: number) => ({
  conversationId,
  senderId: 'someone',
  messageId,
  createdAt: at(minute),
});

function Probe() {
  const unread = useUnread();
  return (
    <div>
      <span data-testid="servers">{[...unread.unreadServerIds].sort().join(',')}</span>
      <span data-testid="mentions">
        {`c1=${unread.channelMentionCount('c1')} s1=${unread.serverMentionCount('s1')} total=${unread.totalMentionCount}`}
      </span>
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
      <span data-testid="directs">
        {`d1=${unread.directUnreadCount('d1')} d2=${unread.directUnreadCount('d2')} total=${unread.totalDirectUnreadCount}`}
      </span>
      <span data-testid="direct-list">
        {unread.unreadDirects.map((d) => `${d.conversationId}=${d.unreadCount}`).join(',')}
      </span>
      <button onClick={() => unread.markDirectRead('d1', DM_ID)} type="button">
        read d1
      </button>
      <button onClick={() => unread.setActiveConversation('d2')} type="button">
        open d2
      </button>
      <button onClick={() => unread.setActiveConversation(null)} type="button">
        close dm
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
      channels: [
        { channelId: 'c1', lastMessageId: 'msg-c1', lastMessageAt: at(1), mentionCount: 2 },
      ],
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

  it('entrega cambios de plataforma y reconexiones mediante el socket compartido', async () => {
    const { api, createSocket, sockets } = setup();
    const refresh = vi.fn();
    function PlatformProbe() { usePlatformStatusUpdates(refresh); return null; }
    const { unmount } = render(
      <AuthContext.Provider value={{ ...auth, isAuthenticated: true } as AuthContextValue}>
        <UnreadProvider api={api} createSocket={createSocket}><PlatformProbe /></UnreadProvider>
      </AuthContext.Provider>,
    );
    await waitFor(() => expect(sockets).toHaveLength(1));
    sockets[0].emit('platform.status.updated', {});
    expect(refresh).toHaveBeenCalledTimes(1);
    sockets[0].emit('connect');
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    sockets[0].emit('platform.status.updated', {});
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('loads mentionCount and follows mention.received and read_state.updated', async () => {
    const { api, createSocket, sockets } = setup([unreadResponse]);
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(text('mentions')).toBe('c1=2 s1=2 total=2'));

    sockets[0]!.emit('mention.received', {
      serverId: 's1',
      channelId: 'c1',
      messageId: 'm3',
      authorId: 'someone',
      createdAt: at(3),
    });
    expect(text('mentions')).toBe('c1=3 s1=3 total=3');

    // Un payload que no cumple el contrato se ignora.
    sockets[0]!.emit('mention.received', { serverId: 's1', channelId: 'c1' });
    expect(text('mentions')).toBe('c1=3 s1=3 total=3');

    sockets[0]!.emit('read_state.updated', {
      channelId: 'c1',
      lastReadAt: at(0),
      mentionCount: 1,
    });
    expect(text('mentions')).toBe('c1=1 s1=1 total=1');

    sockets[0]!.emit('read_state.updated', { readAllAt: at(9) });
    expect(text('mentions')).toBe('c1=0 s1=0 total=0');
  });

  it('a mention in the open channel does not count while visible', async () => {
    const { api, createSocket, sockets } = setup();
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    act(() => screen.getByText('open c2').click());
    sockets[0]!.emit('mention.received', {
      serverId: 's1',
      channelId: 'c2',
      messageId: 'm2',
      authorId: 'someone',
      createdAt: at(2),
    });

    expect(text('mentions')).toBe('c1=0 s1=0 total=0');
    expect(text('channels')).toBe('');
  });

  it('loads `directs` and follows dm.activity and dm_read_state.updated', async () => {
    const { api, createSocket, sockets } = setup([
      {
        servers: [],
        directs: [{ conversationId: 'd1', lastMessageAt: at(1), unreadCount: 2 }],
      },
    ]);
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(text('directs')).toBe('d1=2 d2=0 total=2'));

    sockets[0]!.emit('dm.activity', dmActivity('d1', 'm3', 3));
    sockets[0]!.emit('dm.activity', dmActivity('d2', 'm4', 4));
    expect(text('directs')).toBe('d1=3 d2=1 total=4');
    // La lista del panel, de la más reciente a la más vieja.
    expect(text('direct-list')).toBe('d2=1,d1=3');

    // Payloads que no cumplen el contrato se ignoran.
    sockets[0]!.emit('dm.activity', { conversationId: 'd1' });
    sockets[0]!.emit('dm_read_state.updated', { conversationId: 'd1', lastReadAt: at(9) });
    sockets[0]!.emit('dm_read_state.updated', {
      conversationId: 'd1',
      lastReadAt: at(9),
      unreadCount: -1,
    });
    expect(text('directs')).toBe('d1=3 d2=1 total=4');

    sockets[0]!.emit('dm_read_state.updated', {
      conversationId: 'd1',
      lastReadAt: at(3),
      unreadCount: 0,
    });
    expect(text('directs')).toBe('d1=0 d2=1 total=1');

    // ack-all desde otro dispositivo: todo en 0.
    sockets[0]!.emit('read_state.updated', { readAllAt: at(9) });
    expect(text('directs')).toBe('d1=0 d2=0 total=0');
  });

  it('a DM in the open conversation does not count while visible', async () => {
    const { api, createSocket, sockets } = setup();
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    act(() => screen.getByText('open d2').click());
    sockets[0]!.emit('dm.activity', dmActivity('d2', 'm2', 2));

    expect(text('directs')).toBe('d1=0 d2=0 total=0');
  });

  it('leaving before the view acknowledges an MD restores its persisted unread count', async () => {
    const { api, createSocket, sockets } = setup([
      { servers: [] },
      { servers: [], directs: [{ conversationId: 'd2', lastMessageAt: at(2), unreadCount: 1 }] },
    ]);
    renderProvider({ api, createSocket, isVisible: () => true });
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
    act(() => screen.getByText('open d2').click());
    sockets[0]!.emit('dm.activity', dmActivity('d2', 'm2', 2));
    act(() => screen.getByText('close dm').click());
    await waitFor(() => expect(text('directs')).toBe('d1=0 d2=1 total=1'));
  });

  it('a partial visible-message ack preserves newer unread activity and refreshes the exact count', async () => {
    const { api, createSocket, list, ackDirect } = setup([
      { servers: [], directs: [{ conversationId: 'd1', lastMessageAt: at(8), unreadCount: 3 }] },
      { servers: [], directs: [{ conversationId: 'd1', lastMessageAt: at(8), unreadCount: 1 }] },
    ]);
    renderProvider({ api, createSocket });
    await waitFor(() => expect(text('directs')).toBe('d1=3 d2=0 total=3'));
    act(() => screen.getByText('read d1').click());
    expect(ackDirect).toHaveBeenCalledWith('d1', DM_ID);
    expect(text('directs')).toBe('d1=3 d2=0 total=3');
    await waitFor(() => expect(text('directs')).toBe('d1=1 d2=0 total=1'));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('markDirectRead acks once, optimistically, and restores on failure', async () => {
    const { api, createSocket, ackDirect, list } = setup([
      { servers: [], directs: [{ conversationId: 'd1', lastMessageAt: at(1), unreadCount: 2 }] },
      { servers: [], directs: [{ conversationId: 'd1', lastMessageAt: at(1), unreadCount: 2 }] },
    ]);
    ackDirect.mockRejectedValueOnce(new Error('network down'));
    renderProvider({ api, createSocket });
    await waitFor(() => expect(text('directs')).toBe('d1=2 d2=0 total=2'));

    act(() => screen.getByText('read d1').click());
    expect(ackDirect).toHaveBeenCalledWith('d1', DM_ID);

    // Falló: se loguea, se repite el GET y la conversación vuelve a contar.
    await waitFor(() => expect(text('directs')).toBe('d1=2 d2=0 total=2'));
    expect(list).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      '[unread] could not mark the conversation as read',
      expect.any(Error),
    );

    // Después del fallo se puede reintentar el mismo messageId; si sale bien, no se repite.
    act(() => screen.getByText('read d1').click());
    act(() => screen.getByText('read d1').click());
    expect(ackDirect).toHaveBeenCalledTimes(2);
    expect(text('directs')).toBe('d1=0 d2=0 total=0');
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

  it('keeps the socket when the token is renewed and closes it on logout', async () => {
    const { api, createSocket, sockets } = setup();
    const { rerender } = renderProvider({ api, createSocket });
    await waitFor(() => expect(sockets).toHaveLength(1));

    // Renovación (por ejemplo, desde otra pestaña): el socket toma el token nuevo en
    // su próximo reintento (socketToken.ts), no se corta la conexión.
    auth = { user, accessToken: 'token-2' };
    storeSession({ user, access_token: 'token-2', refresh_token: 'r', expires_in: 3600 });
    rerender(<Probe />);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.disconnected).toBe(false);

    auth = { user: null, accessToken: null };
    rerender(<Probe />);
    expect(sockets[0]!.disconnected).toBe(true);
    expect(sockets).toHaveLength(1);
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

    it('server.deleted notifies, drops the server unread and refetches', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse, { servers: [] }]);
      const onServerDeleted = vi.fn();
      renderWithMembership({ api, createSocket }, { onServerDeleted });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      sockets[0]!.emit('server.deleted', { serverId: 's1' });
      sockets[0]!.emit('server.deleted', {});

      expect(onServerDeleted).toHaveBeenCalledTimes(1);
      expect(onServerDeleted).toHaveBeenCalledWith({ serverId: 's1' });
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

    it('server.updated notifies valid snapshots without touching the unread state', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse]);
      const onServerUpdated = vi.fn();
      renderWithMembership({ api, createSocket }, { onServerUpdated });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      const event = {
        serverId: 's1',
        name: 'Renamed',
        iconUrl: null,
        bannerUrl: 'https://media.test/discordia-media/server_banner/b.webp',
        updatedAt: at(5),
      };
      sockets[0]!.emit('server.updated', event);
      for (const malformed of [
        {},
        { ...event, name: 3 },
        { ...event, iconUrl: undefined },
        { ...event, bannerUrl: 7 },
        { ...event, updatedAt: 'yesterday' },
      ])
        sockets[0]!.emit('server.updated', malformed);

      expect(onServerUpdated).toHaveBeenCalledTimes(1);
      expect(onServerUpdated).toHaveBeenCalledWith(event);
      expect(text('servers')).toBe('s1');
      expect(list).toHaveBeenCalledTimes(1);
    });

    it('report.created and report.resolved reach the listeners without touching unread', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse]);
      const onReportCreated = vi.fn();
      const onReportResolved = vi.fn();
      renderWithMembership({ api, createSocket }, { onReportCreated, onReportResolved });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      const created = { serverId: 's1', reportId: 'r1', targetType: 'MESSAGE', createdAt: at(5) };
      sockets[0]!.emit('report.created', created);
      sockets[0]!.emit('report.created', { ...created, targetType: 'CHANNEL' });
      sockets[0]!.emit('report.created', { ...created, reportId: 7 });
      const resolved = {
        serverId: 's1',
        reportId: 'r1',
        status: 'DISMISSED',
        resolvedBy: 'mod',
        resolvedAt: at(6),
      };
      sockets[0]!.emit('report.resolved', resolved);
      sockets[0]!.emit('report.resolved', { ...resolved, status: 'PENDING' });

      expect(onReportCreated).toHaveBeenCalledTimes(1);
      expect(onReportCreated).toHaveBeenCalledWith(created);
      expect(onReportResolved).toHaveBeenCalledTimes(1);
      expect(onReportResolved).toHaveBeenCalledWith(resolved);
      expect(text('servers')).toBe('s1');
      expect(list).toHaveBeenCalledTimes(1);
    });

    it('useServerUpdates keeps a server list current from server.updated', async () => {
      const { api, createSocket, sockets } = setup([{ servers: [] }]);
      const initial: ServerSummary[] = [
        { id: 's1', name: 'First', iconUrl: null, ownerId: 'me' },
        { id: 's2', name: 'Second', iconUrl: null, ownerId: 'me' },
      ];
      function ServerList() {
        const [servers, setServers] = useState(initial);
        useServerUpdates(setServers);
        return (
          <span data-testid="server-list">
            {servers.map((server) => `${server.id}:${server.name}:${server.bannerUrl ?? '-'}`).join(',')}
          </span>
        );
      }
      render(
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
            <ServerList />
          </UnreadProvider>
        </AuthContext.Provider>,
      );
      await waitFor(() => expect(sockets).toHaveLength(1));
      const update = (name: string, minute: number, serverId = 's1') => ({
        serverId,
        name,
        iconUrl: null,
        bannerUrl: 'banner.png',
        updatedAt: at(minute),
      });

      sockets[0]!.emit('server.updated', update('Newest', 10));
      expect(screen.getByTestId('server-list').textContent).toBe(
        's1:Newest:banner.png,s2:Second:-',
      );
      // Más viejo o igual que el aplicado: se ignora. Un servidor que no está, también.
      sockets[0]!.emit('server.updated', update('Stale', 9));
      sockets[0]!.emit('server.updated', update('Same time', 10));
      sockets[0]!.emit('server.updated', update('Elsewhere', 11, 's3'));
      expect(screen.getByTestId('server-list').textContent).toBe(
        's1:Newest:banner.png,s2:Second:-',
      );
      sockets[0]!.emit('server.updated', update('Later', 11));
      expect(screen.getByTestId('server-list').textContent).toBe(
        's1:Later:banner.png,s2:Second:-',
      );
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

    it('member.timeout.changed: reloads own permissions and notifies listeners, never trusting the payload', async () => {
      const { api, createSocket, sockets, list } = setup([unreadResponse]);
      const onMemberTimeoutChanged = vi.fn();
      const channelAccess = vi.fn();
      const unsubscribe = subscribeChannelAccessChanges('s1', 'me', channelAccess);
      renderWithMembership({ api, createSocket }, { onMemberTimeoutChanged });
      await waitFor(() => expect(text('servers')).toBe('s1'));

      // De otro miembro (vista del moderador): solo el aviso.
      sockets[0]!.emit('member.timeout.changed', { serverId: 's1', userId: 'other-user' });
      expect(channelAccess).not.toHaveBeenCalled();
      // Del propio usuario: además recarga sus permisos de canales.
      sockets[0]!.emit('member.timeout.changed', { serverId: 's1', userId: 'ME' });
      expect(channelAccess).toHaveBeenCalledTimes(1);
      for (const malformed of [{}, { serverId: 's1' }, { userId: 'me' }, null])
        sockets[0]!.emit('member.timeout.changed', malformed);

      expect(onMemberTimeoutChanged.mock.calls).toEqual([
        [{ serverId: 's1', userId: 'other-user' }],
        [{ serverId: 's1', userId: 'ME' }],
      ]);
      expect(text('servers')).toBe('s1');
      expect(list).toHaveBeenCalledTimes(1);
      unsubscribe();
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

describe('UnreadProvider: back to the app (H-06)', () => {
  beforeEach(() => {
    auth = { user, accessToken: 'token-1' };
    storeSession({ user, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    removeStoredSession();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Monta, conecta y espera a que terminen los GET del arranque; devuelve cuántos fueron. */
  const start = async (
    responses: ReadStatesResponse[],
    subscribeResume?: UnreadProviderProps['subscribeResume'],
  ) => {
    const { sockets, createSocket, api, list } = setup(responses);
    renderProvider({ api, createSocket, ...(subscribeResume ? { subscribeResume } : {}) });
    sockets[0]!.emit('connect');
    await waitFor(() => expect(list).toHaveBeenCalled());
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
    return { list, initial: list.mock.calls.length };
  };
  const later = () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + RESUME_REFRESH_MIN_INTERVAL_MS + 1);
  };

  it('refetches /read-states on resume, so a channel the user can no longer see stops counting', async () => {
    let resume: () => void = () => undefined;
    // El arranque ve c1 sin leer; al volver, el servidor ya no lo lista (sin VIEW_CHANNEL).
    const { list, initial } = await start(
      [unreadResponse, unreadResponse, unreadResponse],
      (onResume) => {
        resume = onResume;
        return () => undefined;
      },
    );
    expect(text('servers')).toBe('s1');
    list.mockImplementation(async () => ({ servers: [] }));

    later();
    act(() => resume());
    await waitFor(() => expect(text('servers')).toBe(''));
    expect(text('channels')).toBe('');
    expect(list).toHaveBeenCalledTimes(initial + 1);
  });

  it('at most one refetch every few seconds, even with many focus events', async () => {
    let resume: () => void = () => undefined;
    const { list, initial } = await start([], (onResume) => {
      resume = onResume;
      return () => undefined;
    });

    act(() => {
      resume();
      resume();
    });
    expect(list).toHaveBeenCalledTimes(initial);

    later();
    act(() => {
      resume();
      resume();
    });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(initial + 1));
  });

  it('web default: listens to focus and the tab becoming visible', async () => {
    const { list, initial } = await start([]);

    later();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(initial + 1));
  });
});
