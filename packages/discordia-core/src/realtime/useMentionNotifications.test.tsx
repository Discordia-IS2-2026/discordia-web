import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from './UnreadProvider';
import { useMentionNotifications } from './useMentionNotifications';
import { useUnread } from './useUnread';
import type { NotificationsSocket } from './notificationsSocket';
import type { AuthContextValue, RegisteredUser } from '../types/auth';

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

const mention = (messageId: string, overrides: Record<string, unknown> = {}) => ({
  serverId: 's1',
  channelId: 'c1',
  messageId,
  authorId: 'someone',
  createdAt: '2026-10-05T12:00:00.000Z',
  ...overrides,
});

function Probe() {
  const { mentions, dismiss } = useMentionNotifications();
  const { channelMentionCount } = useUnread();
  return (
    <div>
      <span data-testid="toasts">
        {mentions.map((item) => `${item.messageId}@${item.createdAt}`).join(',')}
      </span>
      <span data-testid="count">{channelMentionCount('c1')}</span>
      <button onClick={() => dismiss('m1')} type="button">
        dismiss m1
      </button>
    </div>
  );
}

const authValue = (): AuthContextValue => ({
  user,
  accessToken: 'token-1',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
});

function renderWithProvider() {
  const sockets: FakeSocket[] = [];
  const createSocket = vi.fn(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as NotificationsSocket;
  });
  const api = {
    list: vi.fn(async () => ({ servers: [] })),
    ack: vi.fn(async () => undefined),
    ackAll: vi.fn(async () => undefined),
    ackDirect: vi.fn(async () => undefined),
  };
  const Wrapper = ({ children }: PropsWithChildren) => (
    <AuthContext.Provider value={authValue()}>
      <UnreadProvider api={api} createSocket={createSocket} isVisible={() => true}>
        {children}
      </UnreadProvider>
    </AuthContext.Provider>
  );
  const view = render(<Probe />, { wrapper: Wrapper });
  return { ...view, sockets, createSocket, api };
}

const text = (testId: string) => screen.getByTestId(testId).textContent;

describe('useMentionNotifications', () => {
  beforeEach(() => {
    storeSession({ user, access_token: 'token-1', refresh_token: 'r', expires_in: 3600 });
  });

  afterEach(() => removeStoredSession());

  it('listens on the UnreadProvider socket instead of opening its own', async () => {
    const { sockets, createSocket, api } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    sockets[0]!.emit('mention.received', mention('m1'));

    // Un solo socket para no leídos, membresía y menciones.
    expect(createSocket).toHaveBeenCalledTimes(1);
    expect(text('toasts')).toBe('m1@2026-10-05T12:00:00.000Z');
    // El mismo evento alimenta el badge de menciones.
    expect(text('count')).toBe('1');
  });

  it('uses the createdAt of the event and keeps only the contract fields', async () => {
    const { sockets, api } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    sockets[0]!.emit('mention.received', mention('m1', { extra: 'ignored' }));

    expect(text('toasts')).toBe('m1@2026-10-05T12:00:00.000Z');
  });

  it('ignores repeats, the current user own mentions and invalid payloads', async () => {
    const { sockets, api } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    sockets[0]!.emit('mention.received', mention('m1'));
    sockets[0]!.emit('mention.received', mention('m1'));
    sockets[0]!.emit('mention.received', mention('m2', { authorId: 'me' }));
    sockets[0]!.emit('mention.received', { messageId: 'm3' });

    expect(text('toasts')).toBe('m1@2026-10-05T12:00:00.000Z');
  });

  it('notify false (muted, level none, no access) counts the mention without a toast', async () => {
    const { sockets, api } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    sockets[0]!.emit('mention.received', mention('m1', { notify: false }));
    expect(text('toasts')).toBe('');
    expect(text('count')).toBe('1');

    // notify true, o ausente (backend viejo), sí avisa.
    sockets[0]!.emit('mention.received', mention('m2', { notify: true }));
    sockets[0]!.emit('mention.received', mention('m3'));
    expect(text('toasts')).toBe('m2@2026-10-05T12:00:00.000Z,m3@2026-10-05T12:00:00.000Z');
    expect(text('count')).toBe('3');
  });

  it('dismisses a notification', async () => {
    const { sockets, api } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    sockets[0]!.emit('mention.received', mention('m1'));

    act(() => screen.getByText('dismiss m1').click());

    expect(text('toasts')).toBe('');
  });

  it('stops listening when unmounted', async () => {
    const { sockets, api, unmount } = renderWithProvider();
    await waitFor(() => expect(api.list).toHaveBeenCalled());

    unmount();

    expect(() => sockets[0]!.emit('mention.received', mention('m1'))).not.toThrow();
  });

  it('without UnreadProvider never receives anything', () => {
    function Bare() {
      const { mentions } = useMentionNotifications();
      return <span data-testid="toasts">{mentions.length}</span>;
    }
    render(
      <AuthContext.Provider value={authValue()}>
        <Bare />
      </AuthContext.Provider>,
    );

    expect(text('toasts')).toBe('0');
  });
});
