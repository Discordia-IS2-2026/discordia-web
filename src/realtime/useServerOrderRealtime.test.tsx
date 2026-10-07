import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Client, StompConfig, IMessage, IFrame } from '@stomp/stompjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  vi.resetModules();
  return { clients: [] as MockClient[], get: vi.fn() };
});
interface MockClient {
  options: StompConfig;
  connectHeaders: unknown;
  activate: ReturnType<typeof vi.fn>;
  deactivate: ReturnType<typeof vi.fn>;
  forceDisconnect: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  watchForReceipt: ReturnType<typeof vi.fn>;
  changed?: (message: IMessage) => void;
  ready?: () => void;
}
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    constructor(options: StompConfig) {
      const client: MockClient = {
        options,
        connectHeaders: {},
        activate: vi.fn(),
        deactivate: vi.fn().mockResolvedValue(undefined),
        forceDisconnect: vi.fn(),
        subscribe: vi.fn((_destination, callback) => {
          client.changed = callback;
        }),
        watchForReceipt: vi.fn((_receipt, callback) => {
          client.ready = callback;
        }),
      };
      mocks.clients.push(client);
      return client;
    }
  },
}));
vi.mock('../../packages/discordia-core/src/api/client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  apiClient: { get: mocks.get },
}));
import { ApiError } from '../../packages/discordia-core/src/api/client';
import {
  AuthContext,
  configureDiscordia,
  createMemoryStorage,
  useServerOrderRealtime,
} from '@discordia/core';

function wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider
      value={{
        user: {
          id: 'member',
          name: 'Member',
          email: 'member@example.test',
          role: 'user',
          created_at: '',
        },
        accessToken: 'token',
        isAuthenticated: true,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
const grant = {
  login: 'unique-client',
  passcode: 'token',
  queue: 'unique-client',
  host: '/',
  destination: '/exchange/discordia.realtime/server.server-a.order.updated',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};
async function connect(client: MockClient) {
  await act(async () => {
    await client.options.beforeConnect?.(client as unknown as Client);
  });
  act(() => {
    client.options.onConnect?.({} as IFrame);
    client.ready?.();
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.clients.length = 0;
  mocks.get.mockResolvedValue(grant);
  configureDiscordia({
    apiUrl: 'http://api',
    messagingUrl: 'http://messaging',
    rabbitmqWsUrl: 'ws://rabbit:15674/ws',
    storage: createMemoryStorage(),
  });
});
afterEach(() => vi.useRealTimers());

it('subscribes directly to RabbitMQ and refreshes after binding, reconnect and matching events', async () => {
  const refresh = vi.fn();
  const { unmount } = renderHook(() => useServerOrderRealtime('server-a', refresh), { wrapper });
  const client = mocks.clients[0];
  expect(client.options.brokerURL).toBe('ws://rabbit:15674/ws');
  await connect(client);
  expect(mocks.get).toHaveBeenCalledWith(
    '/servers/server-a/realtime',
    expect.objectContaining({ headers: { Authorization: 'Bearer token' } }),
  );
  expect(client.connectHeaders).toEqual({ login: grant.login, passcode: 'token', host: '/' });
  expect(client.subscribe).toHaveBeenCalledWith(
    grant.destination,
    expect.any(Function),
    expect.objectContaining({
      'x-queue-name': grant.queue,
      exclusive: 'true',
      'auto-delete': 'true',
      durable: 'false',
      receipt: 'order-ready',
    }),
  );
  act(() => {
    client.changed?.({
      body: JSON.stringify({ type: 'server.order.updated', serverId: 'server-b' }),
    } as IMessage);
    client.changed?.({ body: 'malformed' } as IMessage);
    client.changed?.({
      body: JSON.stringify({ type: 'server.order.updated', serverId: 'server-a' }),
    } as IMessage);
  });
  expect(refresh).toHaveBeenCalledTimes(2);
  await connect(client);
  expect(refresh).toHaveBeenCalledTimes(3);
  unmount();
  expect(client.deactivate).toHaveBeenCalledWith({ force: true });
});

it('closes the previous server subscription and ignores its late events', async () => {
  const refresh = vi.fn();
  const { rerender, unmount } = renderHook(
    ({ serverId }) => useServerOrderRealtime(serverId, refresh),
    { initialProps: { serverId: 'server-a' }, wrapper },
  );
  const first = mocks.clients[0];
  await connect(first);
  rerender({ serverId: 'server-b' });
  expect(first.deactivate).toHaveBeenCalledTimes(1);
  act(() =>
    first.changed?.({
      body: JSON.stringify({ type: 'server.order.updated', serverId: 'server-a' }),
    } as IMessage),
  );
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(mocks.clients).toHaveLength(2);
  unmount();
});

it('pauses the subscription while editing and opens a fresh subscription on resume', async () => {
  const { rerender, unmount } = renderHook(
    ({ enabled }) => useServerOrderRealtime('server-a', vi.fn(), enabled),
    { initialProps: { enabled: true }, wrapper },
  );
  rerender({ enabled: false });
  expect(mocks.clients[0].deactivate).toHaveBeenCalledTimes(1);
  rerender({ enabled: true });
  expect(mocks.clients).toHaveLength(2);
  unmount();
});

it('opens only the surviving connection under StrictMode', () => {
  const { unmount } = renderHook(() => useServerOrderRealtime('server-a', vi.fn()), {
    wrapper,
    reactStrictMode: true,
  });
  expect(mocks.clients).toHaveLength(2);
  act(() => vi.advanceTimersByTime(0));
  expect(mocks.clients[0].activate).not.toHaveBeenCalled();
  expect(mocks.clients[1].activate).toHaveBeenCalledTimes(1);
  unmount();
});

it('stops reconnecting when membership is denied and does not open an unauthorized broker session', async () => {
  mocks.get.mockRejectedValue(new ApiError('membership denied', 403, null));
  const refresh = vi.fn();
  const { unmount } = renderHook(() => useServerOrderRealtime('server-a', refresh), { wrapper });
  await act(async () => {
    await mocks.clients[0].options.beforeConnect?.(mocks.clients[0] as unknown as Client);
  });
  expect(mocks.clients[0].connectHeaders).toEqual({});
  expect(mocks.clients[0].deactivate).toHaveBeenCalled();
  expect(refresh).toHaveBeenCalledTimes(1);
  unmount();
});
