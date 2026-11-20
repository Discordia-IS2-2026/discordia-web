import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthContext,
  configureDiscordia,
  createMemoryStorage,
  removeStoredSession,
  storeSession,
} from '@discordia/core';
import type { AuthContextValue, DirectEvent } from '@discordia/core';
import { useSessionDirectMessagesRealtime } from '../hooks/useSessionDirectMessagesRealtime';
import { DirectMessagesRealtimeProvider } from './DirectMessagesRealtimeProvider';

interface TestSocket {
  handlers: Map<string, (event?: unknown) => void>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

const sockets = vi.hoisted(() => {
  vi.resetModules();
  return { io: vi.fn(), clients: [] as TestSocket[] };
});
vi.mock('socket.io-client', () => ({ io: sockets.io }));

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CHAT = 'dddddddd-dddd-5ddd-8ddd-dddddddddddd';
const auth: AuthContextValue = {
  user: {
    id: A,
    name: 'Ana',
    email: 'ana@test.local',
    role: 'user',
    created_at: '2026-10-08T15:00:00.000Z',
  },
  accessToken: 'access-a',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const event: DirectEvent = {
  eventId: 'incoming-event',
  type: 'dm.created',
  conversation: {
    conversationId: CHAT,
    participantIds: [A, B],
    createdAt: '2026-10-08T15:00:00.000Z',
  },
  message: {
    conversationId: CHAT,
    messageId: '581d3c50-bccb-11f1-8de9-0242ac120002',
    authorId: B,
    content: 'Hola Ana',
    edited: false,
    deleted: false,
    createdAt: '2026-10-08T15:00:00.000Z',
    reactionsCount: 0,
    mentions: [],
  },
};

function EventProbe() {
  const { subscribe, isConnected, syncVersion } = useSessionDirectMessagesRealtime();
  const [lastEvent, setLastEvent] = useState('none');
  useEffect(() => subscribe((received) => setLastEvent(received.eventId)), [subscribe]);
  return (
    <>
      <span data-testid="last-event">{lastEvent}</span>
      <span data-testid="connected">{String(isConnected)}</span>
      <span data-testid="sync-version">{syncVersion}</span>
    </>
  );
}

function TestApp({ session = auth, path = '/app' }: { session?: AuthContextValue; path?: string }) {
  return (
    <AuthContext.Provider value={session}>
      <DirectMessagesRealtimeProvider>
        <MemoryRouter initialEntries={[path]}>
          <Link to="/app">Inicio</Link>
          <Link to="/servers/server-1/channels/channel-1">Canal</Link>
          <Link to="/messages">Mensajes</Link>
          <Routes>
            <Route path="/app" element={<p>Pantalla de inicio</p>} />
            <Route
              path="/servers/:serverId/channels/:channelId"
              element={<p>Pantalla del canal</p>}
            />
            <Route path="/messages" element={<p>Pantalla de mensajes</p>} />
          </Routes>
          <EventProbe />
        </MemoryRouter>
      </DirectMessagesRealtimeProvider>
    </AuthContext.Provider>
  );
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'http://localhost:3000',
    messagingUrl: 'http://localhost:4030',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: auth.user!,
    access_token: auth.accessToken!,
    refresh_token: 'refresh-a',
    expires_in: 3600,
  });
  sockets.clients.length = 0;
  sockets.io.mockReset();
  sockets.io.mockImplementation(() => {
    const handlers = new Map<string, (event?: unknown) => void>();
    const socket = {
      handlers,
      connected: false,
      connect: vi.fn(() => {
        socket.connected = true;
        handlers.get('connect')?.();
      }),
      disconnect: vi.fn(),
      on: vi.fn((name: string, listener: (event?: unknown) => void) =>
        handlers.set(name, listener),
      ),
      off: vi.fn((name: string) => handlers.delete(name)),
      removeAllListeners: vi.fn(() => handlers.clear()),
      io: { opts: { query: {} }, on: vi.fn(), off: vi.fn() },
    };
    sockets.clients.push(socket);
    return socket;
  });
});

afterEach(() => {
  cleanup();
  removeStoredSession();
  vi.restoreAllMocks();
});

describe('session DM connection', () => {
  it('does not connect without an authenticated user', () => {
    render(
      <TestApp session={{ ...auth, user: null, accessToken: null, isAuthenticated: false }} />,
    );
    expect(sockets.io).not.toHaveBeenCalled();
  });

  it('keeps one authenticated connection across home, channel and messages navigation', async () => {
    const user = userEvent.setup();
    const view = render(<TestApp />);
    await waitFor(() => expect(screen.getByTestId('connected')).toHaveTextContent('true'));
    const socket = sockets.clients[0]!;
    expect(sockets.io).toHaveBeenCalledWith(
      '/direct',
      expect.objectContaining({
        auth: { token: 'access-a' },
        query: { token: 'access-a' },
      }),
    );

    await user.click(screen.getByRole('link', { name: 'Canal' }));
    expect(screen.getByText('Pantalla del canal')).toBeVisible();
    act(() => socket.handlers.get('dm.created')?.(event));
    expect(screen.getByTestId('last-event')).toHaveTextContent(event.eventId);
    await user.click(screen.getByRole('link', { name: 'Mensajes' }));
    await user.click(screen.getByRole('link', { name: 'Inicio' }));
    expect(sockets.io).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).not.toHaveBeenCalled();

    view.unmount();
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('does not resync when the tab regains focus, only when the socket reconnects', async () => {
    render(<TestApp />);
    await waitFor(() => expect(screen.getByTestId('connected')).toHaveTextContent('true'));
    expect(screen.getByTestId('sync-version')).toHaveTextContent('1');

    act(() => {
      fireEvent(window, new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByTestId('sync-version')).toHaveTextContent('1');

    act(() => sockets.clients[0]!.handlers.get('connect')?.());
    expect(screen.getByTestId('sync-version')).toHaveTextContent('2');
  });

  it('does not deliver another pair of users private events to session consumers', async () => {
    render(<TestApp />);
    await waitFor(() => expect(screen.getByTestId('connected')).toHaveTextContent('true'));
    act(() =>
      sockets.clients[0]!.handlers.get('dm.created')?.({
        ...event,
        conversation: { ...event.conversation, participantIds: [B, C] },
      }),
    );
    expect(screen.getByTestId('last-event')).toHaveTextContent('none');
  });

  it('disconnects and removes listeners on logout without opening another socket', async () => {
    const view = render(<TestApp />);
    await waitFor(() => expect(screen.getByTestId('connected')).toHaveTextContent('true'));
    const socket = sockets.clients[0]!;
    removeStoredSession();
    view.rerender(
      <TestApp session={{ ...auth, user: null, accessToken: null, isAuthenticated: false }} />,
    );
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.handlers.size).toBe(0);
    expect(sockets.io).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('last-event')).toHaveTextContent('none');
  });

  it('replaces the connection and session subscribers when switching accounts', async () => {
    const view = render(<TestApp />);
    await waitFor(() => expect(screen.getByTestId('connected')).toHaveTextContent('true'));
    const original = sockets.clients[0]!;
    act(() => original.handlers.get('dm.created')?.(event));
    expect(screen.getByTestId('last-event')).toHaveTextContent(event.eventId);
    const next = {
      ...auth,
      user: { ...auth.user!, id: B, name: 'Bruno' },
      accessToken: 'access-b',
    };
    storeSession({
      user: next.user,
      access_token: 'access-b',
      refresh_token: 'refresh-b',
      expires_in: 3600,
    });
    view.rerender(<TestApp session={next} />);
    await waitFor(() => expect(sockets.clients[1]!.connect).toHaveBeenCalledTimes(1));
    expect(original.disconnect).toHaveBeenCalledTimes(1);
    expect(original.handlers.size).toBe(0);
    expect(screen.getByTestId('last-event')).toHaveTextContent('none');
    expect(sockets.io).toHaveBeenLastCalledWith(
      '/direct',
      expect.objectContaining({ auth: { token: 'access-b' } }),
    );
  });
});
