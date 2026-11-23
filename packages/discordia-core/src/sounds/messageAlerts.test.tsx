import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { removeStoredSession, storeSession } from '../auth/authStorage';
import { UnreadProvider } from '../realtime/UnreadProvider';
import { useUnread } from '../realtime/useUnread';
import type { NotificationsSocket } from '../realtime/notificationsSocket';
import type { UnreadProviderProps } from '../realtime/UnreadProvider';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { MessageAlert } from '../realtime/NotificationEventsContext';
import { useMessageAlerts } from './useMessageAlerts';

const user: RegisteredUser = {
  id: 'me',
  name: 'Me',
  email: 'me@discordia.test',
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
};

class FakeSocket {
  handlers = new Map<string, Set<(payload: unknown) => void>>();
  active = true;
  on(event: string, handler: (payload: unknown) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }
  off(event: string, handler: (payload: unknown) => void) {
    this.handlers.get(event)?.delete(handler);
    return this;
  }
  connect() {
    return this;
  }
  disconnect() {
    return this;
  }
  emit(event: string, payload?: unknown) {
    act(() => this.handlers.get(event)?.forEach((handler) => handler(payload)));
  }
}

const createdAt = '2026-11-22T10:00:00.000Z';

function setup({ visible = true }: { visible?: boolean } = {}) {
  const sockets: FakeSocket[] = [];
  const createSocket = (() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as NotificationsSocket;
  }) as UnreadProviderProps['createSocket'];
  const api = {
    list: vi.fn(async () => ({ servers: [] })),
    ack: vi.fn(async () => undefined),
    ackAll: vi.fn(async () => undefined),
    ackDirect: vi.fn(async () => undefined),
  } as NonNullable<UnreadProviderProps['api']>;
  const alerts: MessageAlert[] = [];
  function Probe({
    activeChannel,
    activeConversation,
  }: {
    activeChannel?: string;
    activeConversation?: string;
  }) {
    const { setActiveChannel, setActiveConversation } = useUnread();
    useEffect(() => setActiveChannel(activeChannel ?? null), [activeChannel, setActiveChannel]);
    useEffect(
      () => setActiveConversation(activeConversation ?? null),
      [activeConversation, setActiveConversation],
    );
    useMessageAlerts((alert) => alerts.push(alert));
    return null;
  }
  const view = (props: { activeChannel?: string; activeConversation?: string } = {}) => (
    <AuthContext.Provider
      value={{ user, accessToken: 'token', isAuthenticated: true } as AuthContextValue}
    >
      <UnreadProvider api={api} createSocket={createSocket} isVisible={() => visible}>
        <Probe {...props} />
      </UnreadProvider>
    </AuthContext.Provider>
  );
  return { sockets, alerts, view };
}

beforeEach(() =>
  storeSession({ user, access_token: 'token', refresh_token: 'r', expires_in: 3600 }),
);
afterEach(() => removeStoredSession());

describe('useMessageAlerts', () => {
  it('suena con menciones con aviso, mensajes de canales en "todos" y DMs', async () => {
    const { sockets, alerts, view } = setup();
    render(view());
    await waitFor(() => expect(sockets).toHaveLength(1));

    sockets[0]!.emit('mention.received', {
      serverId: 's1',
      channelId: 'c1',
      messageId: 'm1',
      authorId: 'ana',
      createdAt,
    });
    sockets[0]!.emit('channel.notification', {
      serverId: 's1',
      channelId: 'c2',
      messageId: 'm2',
      authorId: 'ana',
      createdAt,
    });
    sockets[0]!.emit('dm.activity', {
      conversationId: 'd1',
      senderId: 'ana',
      messageId: 'm3',
      createdAt,
    });

    expect(alerts).toEqual([
      { kind: 'mention', messageId: 'm1', targetId: 'c1', authorId: 'ana' },
      { kind: 'channel', messageId: 'm2', targetId: 'c2', authorId: 'ana' },
      { kind: 'direct', messageId: 'm3', targetId: 'd1', authorId: 'ana' },
    ]);
  });

  it('no suena con lo propio, menciones silenciadas, repetidos ni la conversación a la vista', async () => {
    const { sockets, alerts, view } = setup();
    render(view({ activeChannel: 'c1', activeConversation: 'd1' }));
    await waitFor(() => expect(sockets).toHaveLength(1));

    const mention = {
      serverId: 's1',
      channelId: 'c9',
      messageId: 'm1',
      authorId: 'ana',
      createdAt,
    };
    sockets[0]!.emit('mention.received', { ...mention, authorId: 'me' });
    sockets[0]!.emit('mention.received', { ...mention, messageId: 'm2', notify: false });
    sockets[0]!.emit('mention.received', { ...mention, messageId: 'm3', channelId: 'c1' });
    sockets[0]!.emit('dm.activity', {
      conversationId: 'd1',
      senderId: 'ana',
      messageId: 'm4',
      createdAt,
    });
    sockets[0]!.emit('mention.received', { ...mention, messageId: 'm5' });
    sockets[0]!.emit('channel.notification', { ...mention, messageId: 'm5' });

    expect(alerts.map((alert) => alert.messageId)).toEqual(['m5']);
  });

  it('con la app en segundo plano suena aunque sea la conversación abierta', async () => {
    const { sockets, alerts, view } = setup({ visible: false });
    render(view({ activeConversation: 'd1' }));
    await waitFor(() => expect(sockets).toHaveLength(1));

    sockets[0]!.emit('dm.activity', {
      conversationId: 'd1',
      senderId: 'ana',
      messageId: 'm1',
      createdAt,
    });

    expect(alerts).toHaveLength(1);
  });
});
