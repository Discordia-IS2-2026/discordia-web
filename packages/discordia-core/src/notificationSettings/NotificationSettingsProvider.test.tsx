import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from '../realtime/UnreadProvider';
import { useChannelNotifications } from '../realtime/useChannelNotifications';
import type { NotificationsSocket } from '../realtime/notificationsSocket';
import { NotificationSettingsProvider } from './NotificationSettingsProvider';
import type { NotificationSettingsProviderProps } from './NotificationSettingsProvider';
import { useNotificationSettings } from './useNotificationSettings';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { NotificationSettingsResponse } from '../types/notificationSettings';

const user: RegisteredUser = {
  id: 'me',
  name: 'Me',
  email: 'me@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

/** Socket.IO falso: registra handlers y deja emitir eventos del servidor. */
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

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const authValue = (): AuthContextValue => ({
  user,
  accessToken: 'token-1',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
});

let actions: ReturnType<typeof useNotificationSettings>;
type SettingsApi = NonNullable<NotificationSettingsProviderProps['api']>;

function Probe() {
  actions = useNotificationSettings();
  const { notifications } = useChannelNotifications();
  const show = (serverId: string, channelId?: string) => {
    const { level, muted, source } = actions.effectiveLevel(serverId, channelId);
    return `${level}${muted ? '/muted' : ''}@${source}`;
  };
  return (
    <div>
      <span data-testid="s1">{show('s1')}</span>
      <span data-testid="c1">{show('s1', 'c1')}</span>
      <span data-testid="c2">{show('s1', 'c2')}</span>
      <span data-testid="raw-c1">{JSON.stringify(actions.channelSetting('c1') ?? null)}</span>
      <span data-testid="channel-toasts">
        {notifications.map((item) => item.messageId).join(',')}
      </span>
    </div>
  );
}

function renderWithProviders(responses: NotificationSettingsResponse[] = []) {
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
  const api = {
    list: vi.fn<SettingsApi['list']>(
      async () => responses.shift() ?? { servers: [], channels: [] },
    ),
    putServer: vi.fn<SettingsApi['putServer']>(async (serverId, setting) => ({
      serverId,
      ...setting,
    })),
    deleteServer: vi.fn<SettingsApi['deleteServer']>(async () => undefined),
    putChannel: vi.fn<SettingsApi['putChannel']>(async (serverId, channelId, setting) => ({
      serverId,
      channelId,
      ...setting,
    })),
    deleteChannel: vi.fn<SettingsApi['deleteChannel']>(async () => undefined),
  } satisfies SettingsApi;
  const Wrapper = ({ children }: PropsWithChildren) => (
    <AuthContext.Provider value={authValue()}>
      <UnreadProvider api={unreadApi} createSocket={createSocket} isVisible={() => true}>
        <NotificationSettingsProvider api={api}>{children}</NotificationSettingsProvider>
      </UnreadProvider>
    </AuthContext.Provider>
  );
  const view = render(<Probe />, { wrapper: Wrapper });
  return { ...view, sockets, api };
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

describe('NotificationSettingsProvider', () => {
  beforeEach(() => {
    storeSession({ user, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    removeStoredSession();
    vi.restoreAllMocks();
  });

  it('loads the settings and resolves the effective level (default mentions)', async () => {
    renderWithProviders([
      {
        servers: [{ serverId: 's1', level: 'all', muted: false }],
        channels: [{ serverId: 's1', channelId: 'c1', level: null, muted: true }],
      },
    ]);

    await waitFor(() => expect(text('s1')).toBe('all@server'));
    expect(text('c1')).toBe('none/muted@channel');
    expect(text('c2')).toBe('all@server');
  });

  it('loads again on every socket (re)connection and applies updates from other tabs', async () => {
    const { sockets, api } = renderWithProviders();
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
    expect(text('c1')).toBe('mentions@default');

    sockets[0]!.emit('connect');
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));

    sockets[0]!.emit('notification_settings.updated', {
      scopeType: 'server',
      scopeId: 's1',
      serverId: 's1',
      level: null,
      muted: true,
    });
    expect(text('c1')).toBe('none/muted@server');

    // Sin configurar: vuelve a heredar.
    sockets[0]!.emit('notification_settings.updated', {
      scopeType: 'server',
      scopeId: 's1',
      serverId: 's1',
      level: null,
      muted: false,
    });
    expect(text('c1')).toBe('mentions@default');

    sockets[0]!.emit('notification_settings.updated', { scopeType: 'server', scopeId: 's1' });
    expect(text('c1')).toBe('mentions@default');
  });

  it('updates optimistically with PUT, and resets to inherit with DELETE', async () => {
    const { api } = renderWithProviders();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    await act(() => actions.updateChannel('s1', 'c1', { level: 'all', muted: false }));
    expect(api.putChannel).toHaveBeenCalledWith('s1', 'c1', { level: 'all', muted: false });
    expect(text('c1')).toBe('all@channel');
    expect(JSON.parse(text('raw-c1')!)).toEqual({
      serverId: 's1',
      channelId: 'c1',
      level: 'all',
      muted: false,
    });

    await act(() => actions.updateChannel('s1', 'c1', { level: null, muted: false }));
    expect(api.deleteChannel).toHaveBeenCalledWith('c1');
    expect(text('c1')).toBe('mentions@default');

    await act(() => actions.updateServer('s1', { level: 'none', muted: false }));
    expect(api.putServer).toHaveBeenCalledWith('s1', { level: 'none', muted: false });
    await act(() => actions.updateServer('s1', { level: null, muted: false }));
    expect(api.deleteServer).toHaveBeenCalledWith('s1');
  });

  it('rolls back when the backend rejects the change, and rethrows', async () => {
    const { api } = renderWithProviders([
      { servers: [], channels: [{ serverId: 's1', channelId: 'c1', level: 'none', muted: false }] },
    ]);
    await waitFor(() => expect(text('c1')).toBe('none@channel'));
    const pending = deferred<Awaited<ReturnType<SettingsApi['putChannel']>>>();
    api.putChannel.mockReturnValueOnce(pending.promise);

    let result!: Promise<void>;
    act(() => {
      result = actions.updateChannel('s1', 'c1', { level: null, muted: true });
    });
    expect(text('c1')).toBe('none/muted@channel');

    pending.reject(new Error('offline'));
    await act(() => expect(result).rejects.toThrow('offline'));
    expect(text('c1')).toBe('none@channel');
  });

  it('a pending change is not overwritten by a slower GET or by an older socket event', async () => {
    const { api, sockets } = renderWithProviders();
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
    const pending = deferred<Awaited<ReturnType<SettingsApi['putChannel']>>>();
    api.putChannel.mockReturnValueOnce(pending.promise);
    const slowList = deferred<NotificationSettingsResponse>();
    api.list.mockReturnValueOnce(slowList.promise);

    let result!: Promise<void>;
    act(() => {
      result = actions.updateChannel('s1', 'c1', { level: 'all', muted: false });
    });
    sockets[0]!.emit('connect');
    await act(async () =>
      slowList.resolve({
        servers: [{ serverId: 's1', level: 'none', muted: false }],
        channels: [],
      }),
    );
    sockets[0]!.emit('notification_settings.updated', {
      scopeType: 'channel',
      scopeId: 'c1',
      serverId: 's1',
      level: 'none',
      muted: false,
    });

    expect(text('s1')).toBe('none@server');
    expect(text('c1')).toBe('all@channel');
    await act(async () =>
      pending.resolve({ serverId: 's1', channelId: 'c1', level: 'all', muted: false }),
    );
    await result;
    expect(text('c1')).toBe('all@channel');
  });

  it('relays channel.notification to useChannelNotifications, without own or repeated messages', async () => {
    const { sockets, api } = renderWithProviders();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const notification = (messageId: string, authorId = 'someone') => ({
      serverId: 's1',
      channelId: 'c1',
      messageId,
      authorId,
      createdAt: '2026-10-05T12:00:00.000Z',
    });

    sockets[0]!.emit('channel.notification', notification('m1'));
    sockets[0]!.emit('channel.notification', notification('m1'));
    sockets[0]!.emit('channel.notification', notification('m2', 'me'));
    sockets[0]!.emit('channel.notification', { messageId: 'm3' });
    sockets[0]!.emit('channel.notification', notification('m4'));

    expect(text('channel-toasts')).toBe('m1,m4');
  });

  it('without the provider everything inherits the default and changes are refused', async () => {
    function Bare() {
      const settings = useNotificationSettings();
      return <span data-testid="bare">{settings.effectiveLevel('s1', 'c1').level}</span>;
    }
    render(<Bare />);
    expect(text('bare')).toBe('mentions');
  });
});
