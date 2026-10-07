import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  // The global setup imports core before this test installs its socket mock.
  vi.resetModules();
  return { io: vi.fn() };
});
vi.mock('socket.io-client', () => ({ io: mocks.io }));
import {
  AuthContext,
  configureDiscordia,
  createMemoryStorage,
  useServerOrderRealtime,
} from '@discordia/core';

const listeners = new Map<string, (event?: { serverId: string }) => void>();
const socket = {
  on: vi.fn((event: string, callback: (event?: { serverId: string }) => void) =>
    listeners.set(event, callback),
  ),
  off: vi.fn(),
  disconnect: vi.fn(),
  connect: vi.fn(),
};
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
beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  mocks.io.mockReturnValue(socket);
  configureDiscordia({
    apiUrl: 'http://api',
    messagingUrl: 'http://messaging',
    messagingSocketUrl: 'http://messaging',
    serversSocketUrl: 'http://servers-gateway',
    storage: createMemoryStorage(),
  });
});

it('refreshes on connection, reconnection and matching events, and unsubscribes on unmount', () => {
  const refresh = vi.fn();
  const { unmount } = renderHook(() => useServerOrderRealtime('server-a', refresh), { wrapper });
  expect(mocks.io).toHaveBeenCalledWith(
    'http://servers-gateway',
    expect.objectContaining({ path: '/servers/socket.io', query: { serverId: 'server-a', token: 'token' } }),
  );
  act(() => {
    listeners.get('connect')?.();
    listeners.get('connect')?.();
    listeners.get('server.order.updated')?.({ serverId: 'server-b' });
    listeners.get('server.order.updated')?.({ serverId: 'server-a' });
  });
  expect(refresh).toHaveBeenCalledTimes(3);
  unmount();
  expect(socket.off).toHaveBeenCalledWith('server.order.updated', expect.any(Function));
  expect(socket.disconnect).toHaveBeenCalledTimes(1);
});

it('pauses during editing and fetches fresh state when the subscription resumes', () => {
  const refresh = vi.fn();
  const { rerender } = renderHook(
    ({ enabled }) => useServerOrderRealtime('server-a', refresh, enabled),
    { initialProps: { enabled: true }, wrapper },
  );
  rerender({ enabled: false });
  expect(socket.disconnect).toHaveBeenCalledTimes(1);
  rerender({ enabled: true });
  expect(mocks.io).toHaveBeenCalledTimes(2);
  act(() => listeners.get('connect')?.());
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('starts only the surviving WebSocket upgrade under StrictMode', () => {
  vi.useFakeTimers();
  try {
    const { unmount } = renderHook(() => useServerOrderRealtime('server-a', vi.fn()), {
      wrapper,
      reactStrictMode: true,
    });
    expect(mocks.io).toHaveBeenCalledTimes(2);
    expect(mocks.io).toHaveBeenCalledWith(
      'http://servers-gateway',
      expect.objectContaining({ autoConnect: false }),
    );
    expect(socket.connect).not.toHaveBeenCalled();
    act(() => {
      vi.runOnlyPendingTimers();
    });
    expect(socket.connect).toHaveBeenCalledTimes(1);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});
