import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import {
  ApiError,
  AuthContext,
  OwnershipTransfersContext,
  clearThreadCache,
  clearUserProfilesCache,
  readStatesApi,
  serversApi,
  usersApi,
} from '@discordia/core';
import type {
  AuthContextValue,
  OwnershipHistoryItem,
  OwnershipTransfersContextValue,
  VisibleChannel,
  NotificationHistoryItem,
  NotificationHistoryResponse,
  ServerSummary,
} from '@discordia/core';
import { NotificationsPanel } from './NotificationsPanel';
import { formatRelativeTime } from './relativeTime';

const auth: AuthContextValue = {
  user: {
    id: 'me',
    name: 'Yo',
    email: 'yo@test.local',
    role: 'user',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  accessToken: 'token',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};

const servers: ServerSummary[] = [
  { id: 's1', name: 'Alpha', iconUrl: null, ownerId: 'o' },
  { id: 's2', name: 'Beta', iconUrl: null, ownerId: 'o' },
];
const channel = (id: string, name: string, serverId: string): VisibleChannel => ({
  id,
  effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
  serverId,
  name,
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const mention: NotificationHistoryItem = {
  id: 'mention:m1',
  type: 'mention',
  createdAt: minutesAgo(5),
  read: false,
  serverId: 's1',
  channelId: 'c1',
  messageId: 'm1',
  authorId: 'ana',
};
const dm: NotificationHistoryItem = {
  id: 'dm:m2',
  type: 'dm',
  createdAt: minutesAgo(26 * 60),
  read: true,
  conversationId: 'conv-1',
  messageId: 'm2',
  senderId: 'bruno',
};

function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

const renderPanel = (onClose = vi.fn()) => {
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <NotificationsPanel
                  channels={[channel('c1', 'general', 's1')]}
                  id="panel"
                  onClose={onClose}
                  servers={servers}
                />
                <Location />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return { onClose, user: userEvent.setup() };
};

let history: MockInstance<typeof readStatesApi.history>;
const respond = (...pages: Array<NotificationHistoryResponse | Error>) =>
  pages.forEach((page) =>
    page instanceof Error
      ? history.mockRejectedValueOnce(page)
      : history.mockResolvedValueOnce(page),
  );

beforeEach(() => {
  clearUserProfilesCache();
  clearThreadCache();
  history = vi.spyOn(readStatesApi, 'history');
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'ana', name: 'Ana', avatar_url: null },
    { id: 'bruno', name: 'Bruno', avatar_url: null },
  ]);
  vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel('c9', 'anuncios', 's2')]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const openHistory = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('tab', { name: 'Historial' }));
  return screen.getByRole('tabpanel', { name: 'Historial' });
};

describe('notifications panel tabs', () => {
  it('opens on "No leídos", unchanged, and switches with accessible tabs', async () => {
    respond({ items: [], nextCursor: null });
    const { user } = renderPanel();

    const tablist = screen.getByRole('tablist', { name: 'Secciones de notificaciones' });
    const [unread, historyTab] = within(tablist).getAllByRole('tab');
    expect(unread).toHaveAccessibleName('No leídos');
    expect(unread).toHaveAttribute('aria-selected', 'true');
    expect(historyTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel', { name: 'No leídos' })).toHaveTextContent(
      'No tienes mensajes sin leer.',
    );
    expect(screen.getByRole('button', { name: 'Marcar todo como leído' })).toBeInTheDocument();
    expect(history).not.toHaveBeenCalled();

    await user.click(historyTab!);
    expect(historyTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Historial' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar todo como leído' })).toBeNull();
  });

  it('moves between tabs with the arrow keys', async () => {
    respond({ items: [], nextCursor: null });
    const { user } = renderPanel();

    screen.getByRole('tab', { name: 'No leídos' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Historial' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Historial' })).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'No leídos' })).toHaveAttribute('aria-selected', 'true');
  });

  it('reloads the first page every time "Historial" is opened', async () => {
    respond({ items: [mention], nextCursor: null }, { items: [mention, dm], nextCursor: null });
    const { user } = renderPanel();

    await openHistory(user);
    expect(await screen.findAllByRole('link')).toHaveLength(1);

    await user.click(screen.getByRole('tab', { name: 'No leídos' }));
    await openHistory(user);
    await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(2));
    expect(history).toHaveBeenCalledTimes(2);
    expect(history.mock.calls.map((call) => call[0])).toEqual([
      { limit: undefined, types: ['mention', 'dm', 'ownership'] },
      { limit: undefined, types: ['mention', 'dm', 'ownership'] },
    ]);
  });
});

describe('notification history', () => {
  it('describes mentions and DMs with names, server, relative time and an unread dot', async () => {
    respond({ items: [mention, dm], nextCursor: null });
    const { user } = renderPanel();

    const panel = await openHistory(user);

    const mentionLink = await within(panel).findByRole('link', {
      name: /Ana te mencionó en #general/,
    });
    expect(mentionLink).toHaveTextContent('Alpha');
    expect(mentionLink).toHaveTextContent(formatRelativeTime(mention.createdAt));
    expect(within(mentionLink).getByRole('img', { name: 'sin leer' })).toBeInTheDocument();
    expect(mentionLink).toHaveClass('unread');

    const dmLink = within(panel).getByRole('link', { name: /Bruno te mandó un mensaje directo/ });
    expect(dmLink).toHaveTextContent('ayer');
    expect(within(dmLink).queryByRole('img', { name: 'sin leer' })).toBeNull();
    expect(dmLink).not.toHaveClass('unread');
  });

  it('uses placeholders while names are unknown, without breaking the render', async () => {
    vi.mocked(usersApi.getByIds).mockResolvedValue([]);
    vi.mocked(serversApi.listChannels).mockRejectedValue(new Error('offline'));
    respond({
      items: [
        {
          ...mention,
          id: 'mention:x',
          serverId: 'gone',
          channelId: 'c-unknown',
          authorId: 'ghost',
        },
        { ...dm, senderId: 'ghost' },
      ],
      nextCursor: null,
    });
    const { user } = renderPanel();

    const panel = await openHistory(user);

    expect(await within(panel).findByText('Alguien te mencionó en #canal')).toBeInTheDocument();
    expect(within(panel).getByText('Servidor')).toBeInTheDocument();
    expect(within(panel).getByText('Alguien te mandó un mensaje directo')).toBeInTheDocument();
  });

  it('loads channel names of servers that are not open', async () => {
    respond({
      items: [{ ...mention, id: 'mention:m9', serverId: 's2', channelId: 'c9' }],
      nextCursor: null,
    });
    const { user } = renderPanel();

    const panel = await openHistory(user);

    expect(await within(panel).findByText(/te mencionó en #anuncios/)).toBeInTheDocument();
    expect(serversApi.listChannels).toHaveBeenCalledWith('s2', expect.any(AbortSignal));
  });

  it('navigates to the channel or the conversation and closes the panel', async () => {
    respond({ items: [mention, dm], nextCursor: null }, { items: [mention, dm], nextCursor: null });
    const { user, onClose } = renderPanel();

    await openHistory(user);
    await user.click(await screen.findByRole('link', { name: /te mencionó/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('/servers/s1/channels/c1');
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('tab', { name: 'No leídos' }));
    await openHistory(user);
    await user.click(await screen.findByRole('link', { name: /mensaje directo/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('/messages/conv-1');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows "Cargar más" while there is a next cursor', async () => {
    respond({ items: [mention], nextCursor: 'page-2' }, { items: [dm], nextCursor: null });
    const { user } = renderPanel();
    const panel = await openHistory(user);

    await user.click(await within(panel).findByRole('button', { name: 'Cargar más' }));

    await waitFor(() => expect(within(panel).getAllByRole('link')).toHaveLength(2));
    expect(history).toHaveBeenLastCalledWith(
      { limit: undefined, cursor: 'page-2', types: ['mention', 'dm', 'ownership'] },
      expect.any(AbortSignal),
    );
    expect(within(panel).queryByRole('button', { name: 'Cargar más' })).toBeNull();
  });

  it('says there is nothing in the last 30 days when the history is empty', async () => {
    respond({ items: [], nextCursor: null });
    const { user } = renderPanel();

    const panel = await openHistory(user);

    expect(
      await within(panel).findByText('No tenés notificaciones de los últimos 30 días.'),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('link')).toBeNull();
  });

  it('shows the error with a retry button', async () => {
    respond(new ApiError('Servicio no disponible', 503, null), { items: [dm], nextCursor: null });
    const { user } = renderPanel();
    const panel = await openHistory(user);

    const alert = await within(panel).findByRole('alert');
    expect(within(panel).queryByText('No tenés notificaciones de los últimos 30 días.')).toBeNull();

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(await within(panel).findByRole('link', { name: /mensaje directo/ })).toBeInTheDocument();
    expect(within(panel).queryByRole('alert')).toBeNull();
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-10-19T12:00:00.000Z');
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

  it('says "ahora", minutes, hours, "ayer" and days', () => {
    expect(formatRelativeTime(ago(20), now)).toBe('ahora');
    expect(formatRelativeTime(ago(5 * 60), now)).toBe('hace 5 min');
    expect(formatRelativeTime(ago(3 * 3600 + 59), now)).toBe('hace 3 h');
    expect(formatRelativeTime(ago(26 * 3600), now)).toBe('ayer');
    expect(formatRelativeTime(ago(4 * 86400), now)).toBe('hace 4 días');
  });

  it('falls back to the date beyond 30 days', () => {
    expect(formatRelativeTime(ago(40 * 86400), now)).toMatch(/\d+ \w+/);
  });
});

describe('notification history: mentions in threads', () => {
  const threadMention: NotificationHistoryItem = {
    ...mention,
    id: 'mention:t',
    channelId: 't1',
    messageId: 'mt',
  };
  const thread = {
    ...channel('t1', 'Plan de release', 's1'),
    type: 'THREAD' as const,
    parentChannelId: 'c1',
  };

  it('says which thread and parent, and links to the parent with the thread and the message', async () => {
    vi.mocked(serversApi.listChannels).mockResolvedValue([channel('c1', 'general', 's1')]);
    const getThread = vi.spyOn(serversApi, 'getThread').mockResolvedValue(thread as never);
    respond({ items: [threadMention], nextCursor: null });
    const { user } = renderPanel();

    const panel = await openHistory(user);
    const link = await within(panel).findByRole('link', {
      name: /Ana te mencionó en Plan de release · #general/,
    });
    expect(link).toHaveAttribute('href', '/servers/s1/channels/c1?thread=t1&threadMessage=mt');
    expect(getThread).toHaveBeenCalledWith('s1', 't1');
  });

  it('a thread that cannot be resolved says "un hilo" and keeps the route that ServerPage resolves', async () => {
    vi.mocked(serversApi.listChannels).mockResolvedValue([channel('c1', 'general', 's1')]);
    vi.spyOn(serversApi, 'getThread').mockRejectedValue(
      new ApiError('thread not found', 404, null),
    );
    respond({ items: [threadMention], nextCursor: null });
    const { user } = renderPanel();

    const panel = await openHistory(user);
    const link = await within(panel).findByRole('link', { name: /Ana te mencionó en un hilo/ });
    expect(link).toHaveAttribute('href', '/servers/s1/channels/t1?threadMessage=mt');
  });
});

describe('notification history: ownership transfers', () => {
  const request: OwnershipHistoryItem = {
    id: 'ownership:t1',
    type: 'ownership',
    kind: 'request',
    createdAt: minutesAgo(3),
    read: false,
    serverId: 's1',
    transferId: 't1',
    actorId: 'ana',
    status: 'PENDING',
    resolvedAt: null,
  };
  const cancelled: OwnershipHistoryItem = {
    ...request,
    id: 'ownership:t2',
    transferId: 't2',
    serverId: 's2',
    read: true,
    status: 'CANCELLED',
    resolvedAt: minutesAgo(2),
  };
  const accepted: OwnershipHistoryItem = {
    ...request,
    id: 'ownership:t3',
    transferId: 't3',
    kind: 'accepted',
    actorId: 'bruno',
    status: 'ACCEPTED',
    resolvedAt: minutesAgo(1),
  };

  const renderWithTransfers = (markRead = vi.fn(async () => undefined)) => {
    const transfers: OwnershipTransfersContextValue = {
      transfers: [],
      loading: false,
      loadError: false,
      pendingCount: 0,
      // En 0: con avisos sin leer, "No leídos" (la pestaña inicial) también pediría el
      // historial y se llevaría la respuesta preparada para la pestaña Historial.
      unreadCount: 0,
      reload: vi.fn(),
      markRead,
      onUpdated: () => () => undefined,
    };
    render(
      <AuthContext.Provider value={auth}>
        <OwnershipTransfersContext.Provider value={transfers}>
          <MemoryRouter initialEntries={['/app']}>
            <Routes>
              <Route
                path="*"
                element={
                  <NotificationsPanel
                    channels={[channel('c1', 'general', 's1')]}
                    id="panel"
                    onClose={vi.fn()}
                    servers={servers}
                  />
                }
              />
            </Routes>
          </MemoryRouter>
        </OwnershipTransfersContext.Provider>
      </AuthContext.Provider>,
    );
    return { markRead, user: userEvent.setup() };
  };

  it('describes requests and results with names, shows the state and links to the server', async () => {
    history.mockResolvedValueOnce({
      items: [accepted, cancelled, request],
      nextCursor: null,
    } as never);
    const { user } = renderWithTransfers();

    const panel = await openHistory(user);
    const pending = await within(panel).findByRole('link', {
      name: /Ana te pidió que aceptes la propiedad de Alpha/,
    });
    expect(pending).toHaveAttribute('href', '/servers/s1?ownershipTransfers=open');
    expect(pending).toHaveTextContent('Pendiente');

    // Resuelta: se muestra el estado y solo lleva al servidor (no se ofrece aceptarla).
    const resolved = within(panel).getByRole('link', {
      name: /Ana te pidió que aceptes la propiedad de Beta/,
    });
    expect(resolved).toHaveTextContent('Cancelada');
    expect(resolved).toHaveAttribute('href', '/servers/s2');

    const result = within(panel).getByRole('link', {
      name: /Bruno aceptó la transferencia de Alpha/,
    });
    expect(result).toHaveAttribute('href', '/servers/s1');
  });

  it('marks the ownership notices read when one is tapped (not when a mention is)', async () => {
    history.mockResolvedValueOnce({ items: [request, mention], nextCursor: null } as never);
    const { user, markRead } = renderWithTransfers();

    const panel = await openHistory(user);
    await user.click(
      await within(panel).findByRole('link', { name: /Ana te mencionó en #general/ }),
    );
    expect(markRead).not.toHaveBeenCalled();
  });

  it('tapping a request marks the notices read', async () => {
    history.mockResolvedValueOnce({ items: [request], nextCursor: null } as never);
    const { user, markRead } = renderWithTransfers();

    const panel = await openHistory(user);
    await user.click(
      await within(panel).findByRole('link', { name: /te pidió que aceptes la propiedad/ }),
    );
    expect(markRead).toHaveBeenCalledTimes(1);
  });
});
