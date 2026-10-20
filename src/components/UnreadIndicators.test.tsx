import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { UnreadContext, removeStoredSession, storeSession } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import type { Channel, ServerSummary, UnreadContextValue, UnreadServer } from '@discordia/core';
import { ServerRail } from './ServerRail';
import { ServerSidebar } from './ServerSidebar';
import { TopNavigation } from './TopNavigation';
import { ACK_DEBOUNCE_MS, ChannelView } from './messaging/ChannelView';

const conversation = vi.hoisted(() => ({ lastMessageId: null as string | null }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    useAuth: () => ({ user: null, logout: vi.fn() }),
    useVoicePresence: () => ({ presence: {}, isConnected: false }),
    useChannelRealtime: () => ({
      messages: [],
      pending: [],
      isLoading: false,
      error: null,
      isLoadingOlder: false,
      olderError: null,
      hasMore: false,
      lastMessageId: conversation.lastMessageId,
      reactionDetails: {},
      isConnected: true,
      connectionError: null,
      send: vi.fn(),
    }),
  };
});

vi.mock('./UserProfileMenu', () => ({ UserProfileMenu: () => null }));
// La voz (VoiceProvider / presencia por socket) se prueba en sus propios tests.
vi.mock('../voice/useVoice', () => ({
  useVoice: () => ({
    status: 'idle',
    activeChannel: null,
    isMuted: false,
    liveMuted: {},
    speaking: {},
    error: null,
    micError: null,
    join: vi.fn(),
    leave: vi.fn(),
    toggleMute: vi.fn(),
    dismissError: vi.fn(),
  }),
}));
vi.mock('./messaging/MessageList', () => ({ MessageList: () => null }));

const servers: ServerSummary[] = [
  { id: 's1', name: 'Alpha', iconUrl: null, ownerId: 'o' },
  { id: 's2', name: 'Beta', iconUrl: null, ownerId: 'o' },
];

const makeChannel = (id: string, name: string, serverId = 's1'): Channel => ({
  id,
  serverId,
  name,
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
});

function unreadValue(overrides: Partial<UnreadContextValue> = {}): UnreadContextValue {
  return {
    isChannelUnread: () => false,
    unreadServerIds: new Set(),
    unreadByServer: [],
    markChannelRead: vi.fn(),
    markAllRead: vi.fn(async () => undefined),
    setActiveChannel: vi.fn(),
    ...overrides,
  };
}

function renderWith(value: UnreadContextValue, ui: ReactNode, path = '/servers/s1') {
  return render(
    <UnreadContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </UnreadContext.Provider>,
  );
}

describe('ServerRail', () => {
  it('shows an accessible dot only on servers with something unread', () => {
    renderWith(
      unreadValue({ unreadServerIds: new Set(['s2']) }),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers}
      />,
    );

    const alpha = screen.getByRole('link', { name: 'Alpha' });
    const beta = screen.getByRole('link', { name: /Beta/ });
    expect(within(alpha).queryByRole('img', { name: 'tiene mensajes sin leer' })).toBeNull();
    expect(within(beta).getByRole('img', { name: 'tiene mensajes sin leer' })).toBeInTheDocument();
  });
});

describe('ServerRail with a suspended server', () => {
  it('shows it marked and without a link, even if it had unread messages', () => {
    renderWith(
      unreadValue({ unreadServerIds: new Set(['s2']) }),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers.map((server) =>
          server.id === 's2' ? { ...server, status: 'suspended' as const } : server,
        )}
      />,
    );

    expect(screen.getByRole('link', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Beta/ })).toBeNull();
    const suspended = screen.getByText('Beta (suspendido)').closest('.server-button')!;
    expect(suspended).toHaveAttribute('aria-disabled', 'true');
    expect(
      within(suspended as HTMLElement).queryByRole('img', { name: 'tiene mensajes sin leer' }),
    ).toBeNull();
  });

  it('explains the suspension in a tooltip on hover and on keyboard focus', () => {
    renderWith(
      unreadValue(),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers.map((server) =>
          server.id === 's2' ? { ...server, status: 'suspended' as const } : server,
        )}
      />,
    );
    const suspended = screen.getByText('Beta (suspendido)').closest('.server-button')!;
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.mouseEnter(suspended);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('Beta está suspendido por el staff de Discordia');
    expect(suspended).toHaveAttribute('aria-describedby', tooltip.id);

    fireEvent.mouseLeave(suspended);
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.focus(suspended);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.blur(suspended);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('ServerSidebar', () => {
  const channels = [makeChannel('c1', 'general'), makeChannel('c2', 'random')];

  const renderSidebar = (unread: string[], path: string) =>
    renderWith(
      unreadValue({ isChannelUnread: (id) => unread.includes(id) }),
      <ServerSidebar
        categories={[]}
        channels={channels}
        error={null}
        isLoading={false}
        onCreateChannel={vi.fn()}
        onRetry={vi.fn()}
        server={{ name: 'Alpha' }}
        serverId="s1"
      />,
      path,
    );

  it('renders unread channels bold with a dot', () => {
    renderSidebar(['c2'], '/servers/s1');

    const random = screen.getByRole('link', { name: /random/ });
    expect(random).toHaveClass('unread');
    expect(
      within(random).getByRole('img', { name: 'tiene mensajes sin leer' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'general' })).not.toHaveClass('unread');
  });

  it('never shows the active channel as unread', () => {
    renderSidebar(['c1', 'c2'], '/servers/s1/channels/c1');

    const general = screen.getByRole('link', { name: 'general' });
    expect(general).toHaveClass('selected');
    expect(general).not.toHaveClass('unread');
    expect(within(general).queryByRole('img')).toBeNull();
    expect(screen.getByRole('link', { name: /random/ })).toHaveClass('unread');
  });
});

describe('notifications panel', () => {
  const unreadByServer: UnreadServer[] = [
    {
      serverId: 's2',
      channels: [
        { channelId: 'c3', lastMessageId: 'm3', lastMessageAt: '2026-10-05T12:30:00.000Z' },
      ],
    },
    {
      serverId: 's1',
      channels: [
        { channelId: 'c1', lastMessageId: 'm1', lastMessageAt: '2026-10-05T12:10:00.000Z' },
      ],
    },
  ];

  beforeEach(() => {
    storeSession({
      user: {
        id: 'me',
        name: 'Me',
        email: 'me@x.test',
        role: 'user',
        created_at: '2026-01-01T00:00:00.000Z',
      },
      access_token: 'token',
      refresh_token: 'refresh',
      expires_in: 3600,
    });
    global.fetch = vi.fn(async (input) => {
      if (input.toString().endsWith('/servers/s2/channels')) {
        return new Response(JSON.stringify([makeChannel('c3', 'anuncios', 's2')]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
  });

  afterEach(() => removeStoredSession());

  const renderNavigation = (value: UnreadContextValue) =>
    renderWith(
      value,
      <TopNavigation
        channels={[makeChannel('c1', 'general')]}
        onOpenOwnershipTransfers={vi.fn()}
        servers={servers}
      />,
    );

  it('lists unread channels grouped by server, with names and links', async () => {
    const user = userEvent.setup();
    renderNavigation(unreadValue({ unreadByServer, unreadServerIds: new Set(['s1', 's2']) }));

    const toggle = screen.getByRole('button', { name: 'Notificaciones, tiene mensajes sin leer' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const panel = screen.getByRole('dialog', { name: 'Mensajes sin leer' });
    expect(within(panel).getByText('Beta')).toBeInTheDocument();
    expect(within(panel).getByText('Alpha')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /general/ })).toHaveAttribute(
      'href',
      '/servers/s1/channels/c1',
    );
    // Canal de un servidor no abierto: el nombre se pide a servers.
    expect(await within(panel).findByRole('link', { name: /anuncios/ })).toHaveAttribute(
      'href',
      '/servers/s2/channels/c3',
    );
  });

  it('marks everything as read', async () => {
    const user = userEvent.setup();
    const markAllRead = vi.fn(async () => undefined);
    renderNavigation(
      unreadValue({ unreadByServer, unreadServerIds: new Set(['s1']), markAllRead }),
    );

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await user.click(screen.getByRole('button', { name: 'Marcar todo como leído' }));

    expect(markAllRead).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state when nothing is unread', async () => {
    const user = userEvent.setup();
    renderNavigation(unreadValue());

    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));

    expect(screen.getByText('No tenés mensajes sin leer.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
  });

  it('closes with Escape and when following a link', async () => {
    const user = userEvent.setup();
    renderNavigation(unreadValue({ unreadByServer, unreadServerIds: new Set(['s1']) }));

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await user.click(screen.getByRole('link', { name: /general/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ChannelView ack', () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    conversation.lastMessageId = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderView = (value: UnreadContextValue) =>
    renderWith(value, <ChannelView channelId="c1" />, '/servers/s1/channels/c1');

  it('registers the open channel and acks its last message after the debounce', () => {
    const value = unreadValue();
    conversation.lastMessageId = 'm1';
    const { unmount } = renderView(value);

    expect(value.setActiveChannel).toHaveBeenCalledWith('c1');
    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS - 1));
    expect(value.markChannelRead).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(value.markChannelRead).toHaveBeenCalledWith('c1', 'm1');

    unmount();
    expect(value.setActiveChannel).toHaveBeenLastCalledWith(null);
  });

  it('does nothing for a channel without messages', () => {
    const value = unreadValue();
    renderView(value);

    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS * 4));
    expect(value.markChannelRead).not.toHaveBeenCalled();
  });

  it('waits for the tab to be visible', () => {
    const value = unreadValue();
    visibility = 'hidden';
    conversation.lastMessageId = 'm1';
    renderView(value);

    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS * 4));
    expect(value.markChannelRead).not.toHaveBeenCalled();

    visibility = 'visible';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS));
    expect(value.markChannelRead).toHaveBeenCalledWith('c1', 'm1');
  });

  it('acks again, once, when a newer message is loaded', () => {
    const value = unreadValue();
    conversation.lastMessageId = 'm1';
    const { rerender } = renderView(value);
    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS));

    conversation.lastMessageId = 'm2';
    rerender(
      <UnreadContext.Provider value={value}>
        <MemoryRouter initialEntries={['/servers/s1/channels/c1']}>
          <Routes>
            <Route path="*" element={<ChannelView channelId="c1" />} />
          </Routes>
        </MemoryRouter>
      </UnreadContext.Provider>,
    );
    act(() => vi.advanceTimersByTime(ACK_DEBOUNCE_MS));

    expect(value.markChannelRead).toHaveBeenNthCalledWith(1, 'c1', 'm1');
    expect(value.markChannelRead).toHaveBeenNthCalledWith(2, 'c1', 'm2');
    expect(value.markChannelRead).toHaveBeenCalledTimes(2);
  });
});
