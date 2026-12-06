import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  ApiError,
  OwnershipTransfersContext,
  UnreadContext,
  clearThreadCache,
  clearUserProfilesCache,
  serversApi,
  removeStoredSession,
  storeSession,
} from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import type {
  Channel,
  OwnershipHistoryItem,
  OwnershipTransfersContextValue,
  ServerSummary,
  UnreadContextValue,
  UnreadDirect,
  UnreadServer,
} from '@discordia/core';
import { ServerRail } from '../features/layout/ServerRail';
import { ChannelSidebar as ServerSidebar } from '../features/layout/sidebar/ChannelSidebar';
import { HeaderActions } from '../features/layout/AppHeader';
import { ACK_DEBOUNCE_MS, ChannelView } from '../features/chat/ChannelView';

const conversation = vi.hoisted(() => ({ lastMessageId: null as string | null }));
const auth = vi.hoisted(() => ({ user: null as { id: string; name: string } | null }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    useAuth: () => ({ user: auth.user, logout: vi.fn() }),
    useVoicePresence: () => ({ presence: {}, isConnected: false }),
    // Usa el useAuth interno del paquete, que este mock no reemplaza.
    useServerPermissions: () => ({ permissions: null, isLoading: false, error: null }),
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
      typingUserIds: [],
      notifyTyping: () => {},
      send: vi.fn(),
    }),
  };
});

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
    channelMentionCount: () => 0,
    serverMentionCount: () => 0,
    totalMentionCount: 0,
    directUnreadCount: () => 0,
    totalDirectUnreadCount: 0,
    unreadDirects: [],
    markChannelRead: vi.fn(),
    markDirectRead: vi.fn(),
    markAllRead: vi.fn(async () => undefined),
    setActiveChannel: vi.fn(),
    setActiveConversation: vi.fn(),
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
  it('the profile shortcut opens the profile and hides from lg, where the user panel is always visible', () => {
    const onOpenProfile = vi.fn();
    renderWith(
      unreadValue(),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onOpenProfile={onOpenProfile}
        onRetry={vi.fn()}
        servers={servers}
      />,
    );

    const profile = screen.getByRole('button', { name: 'Ver perfil' });
    // jsdom no aplica media queries: se verifica la clase que lo oculta en pantallas grandes.
    expect(profile).toHaveClass('lg:hidden');
    // Sigue abajo de todo, como antes.
    expect(profile).toHaveClass('mt-auto');
    fireEvent.click(profile);
    expect(onOpenProfile).toHaveBeenCalledOnce();
  });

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

  it('shows the unread pill and a mention badge with the server total, hidden at 0', () => {
    const totals: Record<string, number> = { s1: 0, s2: 3 };
    renderWith(
      unreadValue({
        unreadServerIds: new Set(['s1', 's2']),
        serverMentionCount: (serverId) => totals[serverId] ?? 0,
      }),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers}
      />,
    );

    const alpha = screen.getByRole('link', { name: /Alpha/ });
    const beta = screen.getByRole('link', { name: /Beta/ });
    expect(alpha).toHaveAttribute('data-unread');
    expect(within(alpha).getByRole('img', { name: 'tiene mensajes sin leer' })).toBeInTheDocument();
    expect(within(alpha).queryByRole('img', { name: /menci/ })).toBeNull();
    const badge = within(beta).getByRole('img', { name: '3 menciones' });
    expect(badge).toHaveTextContent('3');
    expect(badge).toHaveAttribute('data-mention-badge');
  });

  it('caps the server badge at 99+ and keeps the real number in the label', () => {
    renderWith(
      unreadValue({ unreadServerIds: new Set(['s1']), serverMentionCount: () => 150 }),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={[servers[0]!]}
      />,
    );

    expect(screen.getByRole('img', { name: '150 menciones' })).toHaveTextContent('99+');
  });
});

describe('ServerRail direct messages badge', () => {
  const renderRail = (totalDirectUnreadCount: number) =>
    renderWith(
      unreadValue({ totalDirectUnreadCount }),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers}
      />,
    );

  it('shows the total of unread DMs on the direct messages link', () => {
    renderRail(3);

    const link = screen.getByRole('link', { name: 'Mensajes directos, 3 mensajes sin leer' });
    const badge = within(link).getByRole('img', { name: '3 mensajes sin leer' });
    expect(badge).toHaveTextContent('3');
    expect(badge).toHaveAttribute('data-mention-badge');
  });

  it('shows the app logo (as on mobile) instead of a "D", keeping its label and destination', () => {
    renderRail(0);

    const link = screen.getByRole('link', { name: 'Mensajes directos' });
    expect(link).toHaveAttribute('href', '/messages');
    expect(link).not.toHaveTextContent('D');
    const logo = link.querySelector('[data-app-logo] img');
    expect(logo).toHaveAttribute('src', '/icons/app-logo.png');
    // Decorativo: el nombre lo da la etiqueta del link.
    expect(logo).toHaveAttribute('alt', '');
  });

  it('uses the servers\' left pill: tall when open, a dot with unread DMs, none otherwise', () => {
    const { unmount } = renderRail(3);
    const link = screen.getByRole('link', { name: 'Mensajes directos, 3 mensajes sin leer' });
    const pill = link.querySelector('.rounded-r-full.bg-white');
    expect(pill).toHaveClass('h-2');
    unmount();

    const { unmount: unmountIdle } = renderRail(0);
    expect(
      screen.getByRole('link', { name: 'Mensajes directos' }).querySelector('.rounded-r-full'),
    ).toBeNull();
    unmountIdle();

    // Abiertos los mensajes directos: la pastilla alta, como un servidor activo.
    renderWith(
      unreadValue(),
      <ServerRail
        error={null}
        isLoading={false}
        onCreateServer={vi.fn()}
        onRetry={vi.fn()}
        servers={servers}
      />,
      '/messages',
    );
    expect(
      screen.getByRole('link', { name: 'Mensajes directos' }).querySelector('.rounded-r-full'),
    ).toHaveClass('h-8');
  });

  it('hides the badge at 0 and caps it at 99+', () => {
    const { unmount } = renderRail(0);
    const link = screen.getByRole('link', { name: 'Mensajes directos' });
    expect(within(link).queryByRole('img')).toBeNull();
    unmount();

    renderRail(120);
    expect(screen.getByRole('img', { name: '120 mensajes sin leer' })).toHaveTextContent('99+');
  });

  it('lights the bell dot with only DMs, without adding them to its badge', () => {
    renderWith(
      unreadValue({ totalDirectUnreadCount: 5 }),
      <HeaderActions
        channels={[]}
        mentionCount={0}
        onOpenOwnershipTransfers={vi.fn()}
        servers={servers}
      />,
    );

    const bell = screen.getByRole('button', { name: 'Notificaciones, tiene mensajes sin leer' });
    expect(bell.querySelector('[data-unread-dot]')).not.toBeNull();
    expect(bell).not.toHaveTextContent(/\d/);
  });

  it('keeps the bell dot off with nothing unread', () => {
    renderWith(
      unreadValue(),
      <HeaderActions
        channels={[]}
        mentionCount={0}
        onOpenOwnershipTransfers={vi.fn()}
        servers={servers}
      />,
    );

    const bell = screen.getByRole('button', { name: 'Notificaciones' });
    expect(bell.querySelector('[data-unread-dot]')).toBeNull();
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
    const suspended = screen.getByText('Beta (suspendido)').closest('[data-suspended]')!;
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
    const suspended = screen.getByText('Beta (suspendido)').closest('[data-suspended]')!;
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
    expect(random).toHaveAttribute('data-unread');
    expect(
      within(random).getByRole('img', { name: 'tiene mensajes sin leer' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'general' })).not.toHaveAttribute('data-unread');
  });

  it('never shows the active channel as unread', () => {
    renderSidebar(['c1', 'c2'], '/servers/s1/channels/c1');

    const general = screen.getByRole('link', { name: 'general' });
    expect(general).toHaveAttribute('aria-current', 'page');
    expect(within(general).queryByRole('img')).toBeNull();
    expect(screen.getByRole('link', { name: /random/ })).toHaveAttribute('data-unread');
  });
});

describe('ServerSidebar mention badges', () => {
  const channels = [makeChannel('c1', 'general'), makeChannel('c2', 'random')];
  const counts: Record<string, number> = { c1: 4, c2: 0 };

  const renderSidebar = (path: string) =>
    renderWith(
      unreadValue({
        isChannelUnread: () => true,
        channelMentionCount: (channelId) => counts[channelId] ?? 0,
      }),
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

  it('shows the mention count next to the channel name, hidden at 0', () => {
    renderSidebar('/servers/s1');

    const general = screen.getByRole('link', { name: /general/ });
    const badge = within(general).getByRole('img', { name: '4 menciones' });
    expect(badge).toHaveTextContent('4');
    expect(badge).toHaveAttribute('data-mention-badge');
    expect(general).toHaveAttribute('data-unread');
    expect(
      within(screen.getByRole('link', { name: /random/ })).queryByRole('img', { name: /menci/ }),
    ).toBeNull();
  });

  it('never shows mentions on the open channel', () => {
    renderSidebar('/servers/s1/channels/c1');

    expect(
      within(screen.getByRole('link', { name: /general/ })).queryByRole('img', { name: /menci/ }),
    ).toBeNull();
  });
});

describe('notifications bell', () => {
  const renderBell = (mentionCount: number) =>
    renderWith(
      unreadValue({ unreadServerIds: new Set(['s1']) }),
      <HeaderActions
        channels={[]}
        mentionCount={mentionCount}
        onOpenOwnershipTransfers={vi.fn()}
        servers={servers}
      />,
    );

  it('shows the total of unread mentions in its label and badge', () => {
    renderBell(3);

    const bell = screen.getByRole('button', { name: 'Notificaciones, 3 menciones' });
    expect(bell).toHaveTextContent('3');
  });

  it('keeps its own 9+ cap and hides the badge at 0', () => {
    const { unmount } = renderBell(12);
    expect(screen.getByRole('button', { name: 'Notificaciones, 12 menciones' })).toHaveTextContent(
      '9+',
    );
    unmount();

    renderBell(0);
    expect(screen.getByRole('button', { name: /^Notificaciones/ })).not.toHaveTextContent(/\d/);
  });
});

describe('notifications panel', () => {
  const unreadByServer: UnreadServer[] = [
    {
      serverId: 's2',
      channels: [
        {
          channelId: 'c3',
          lastMessageId: 'm3',
          lastMessageAt: '2026-10-05T12:30:00.000Z',
          mentionCount: 0,
        },
      ],
    },
    {
      serverId: 's1',
      channels: [
        {
          channelId: 'c1',
          lastMessageId: 'm1',
          lastMessageAt: '2026-10-05T12:10:00.000Z',
          mentionCount: 0,
        },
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
    clearUserProfilesCache();
    global.fetch = vi.fn(async (input) => {
      const url = input.toString();
      if (url.endsWith('/direct-conversations/d1')) {
        return new Response(
          JSON.stringify({
            conversationId: 'd1',
            participantIds: ['me', 'u-bruno'],
            createdAt: '2026-10-01T00:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/users?ids=')) {
        return new Response(JSON.stringify([{ id: 'u-bruno', name: 'Bruno', avatar_url: null }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/servers/s2/channels')) {
        return new Response(JSON.stringify([makeChannel('c3', 'anuncios', 's2')]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
  });

  afterEach(() => {
    removeStoredSession();
    auth.user = null;
  });

  function Location() {
    return <span data-testid="location">{useLocation().pathname}</span>;
  }

  const renderNavigation = (value: UnreadContextValue) =>
    renderWith(
      value,
      <>
        <HeaderActions
          channels={[makeChannel('c1', 'general')]}
          mentionCount={0}
          onOpenOwnershipTransfers={vi.fn()}
          servers={servers}
        />
        <Location />
      </>,
    );

  // d1 (con Bruno) es la más reciente; d2 no se puede cargar.
  const unreadDirects: UnreadDirect[] = [
    { conversationId: 'd1', lastMessageAt: '2026-10-05T12:40:00.000Z', unreadCount: 3 },
    { conversationId: 'd2', lastMessageAt: '2026-10-05T12:20:00.000Z', unreadCount: 1 },
  ];
  const withDirects = (overrides: Partial<UnreadContextValue> = {}) =>
    unreadValue({ unreadDirects, totalDirectUnreadCount: 4, ...overrides });

  it('lists unread channels grouped by server, with names and links', async () => {
    const user = userEvent.setup();
    renderNavigation(unreadValue({ unreadByServer, unreadServerIds: new Set(['s1', 's2']) }));

    const toggle = screen.getByRole('button', { name: 'Notificaciones, tiene mensajes sin leer' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const panel = screen.getByRole('dialog', { name: 'Notificaciones' });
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

    expect(screen.getByText('No tienes mensajes sin leer.')).toBeInTheDocument();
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
  it('lists unread DMs with the other participant and the unread count', async () => {
    const user = userEvent.setup();
    auth.user = { id: 'me', name: 'Me' };
    renderNavigation(withDirects());

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
    const panel = screen.getByRole('dialog', { name: 'Notificaciones' });
    const directs = within(panel).getByText('Mensajes directos').closest('li')!;
    const links = within(directs).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/messages/d1',
      '/messages/d2',
    ]);
    expect(await within(links[0]!).findByText('Bruno')).toBeInTheDocument();
    expect(within(links[0]!).getByText('B')).toHaveClass('direct-avatar');
    expect(within(links[0]!).getByRole('img', { name: '3 mensajes sin leer' })).toHaveTextContent(
      '3',
    );
    // Sin la conversación cargada: nombre e inicial genéricos, el link sigue andando.
    expect(within(links[1]!).getByText('Usuario')).toBeInTheDocument();
    expect(within(links[1]!).getByRole('img', { name: '1 mensaje sin leer' })).toBeInTheDocument();
  });

  it('shows no DM section without unread DMs', async () => {
    const user = userEvent.setup();
    renderNavigation(unreadValue({ unreadByServer, unreadServerIds: new Set(['s1']) }));

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));

    const panel = screen.getByRole('dialog', { name: 'Notificaciones' });
    expect(within(panel).queryByText('Mensajes directos')).toBeNull();
    expect(within(panel).queryByRole('link', { name: /mensajes? sin leer/ })).toBeNull();
  });

  it('navigates to the conversation and closes the panel', async () => {
    const user = userEvent.setup();
    auth.user = { id: 'me', name: 'Me' };
    renderNavigation(withDirects());

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await user.click(await screen.findByRole('link', { name: /Bruno/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/messages/d1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with only DMs unread: no empty state and "mark all" enabled', async () => {
    const user = userEvent.setup();
    const markAllRead = vi.fn(async () => undefined);
    renderNavigation(withDirects({ markAllRead }));

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));

    expect(screen.queryByText('No tienes mensajes sin leer.')).toBeNull();
    const markAll = screen.getByRole('button', { name: 'Marcar todo como leído' });
    expect(markAll).toBeEnabled();
    await user.click(markAll);
    expect(markAllRead).toHaveBeenCalledTimes(1);
  });

  it('shows channels and DMs together', async () => {
    const user = userEvent.setup();
    renderNavigation(withDirects({ unreadByServer, unreadServerIds: new Set(['s1', 's2']) }));

    await user.click(screen.getByRole('button', { name: /Notificaciones/ }));

    const panel = screen.getByRole('dialog', { name: 'Notificaciones' });
    expect(within(panel).getByText('Mensajes directos')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /general/ })).toBeInTheDocument();
    expect(within(panel).queryByText('No tienes mensajes sin leer.')).toBeNull();
  });

  describe('ownership transfer notices in "No leídos"', () => {
    const notice = (
      id: string,
      overrides: Partial<OwnershipHistoryItem> = {},
    ): OwnershipHistoryItem => ({
      id: `ownership:${id}`,
      type: 'ownership',
      kind: 'request',
      createdAt: '2026-12-05T10:00:00.000Z',
      read: false,
      serverId: 's1',
      transferId: id,
      actorId: 'u-bruno',
      status: 'PENDING',
      resolvedAt: null,
      ...overrides,
    });

    /** El historial `types=ownership` que devuelve notifications. */
    let historyItems: OwnershipHistoryItem[];
    let historyCalls: string[];
    beforeEach(() => {
      historyItems = [];
      historyCalls = [];
      const base = global.fetch;
      global.fetch = vi.fn(async (input, init) => {
        const url = input.toString();
        if (url.includes('/read-states/history')) {
          historyCalls.push(url);
          return new Response(JSON.stringify({ items: historyItems, nextCursor: null }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return base(input, init);
      }) as typeof fetch;
    });

    let setOwnershipUnread: (count: number) => void = () => undefined;
    let markRead: ReturnType<typeof vi.fn>;
    /** Provider falso con el contador manejable (el real lo mueven el socket y el ack). */
    function OwnershipHost({ initial, children }: { initial: number; children: ReactNode }) {
      const [unreadCount, setUnreadCount] = useState(initial);
      setOwnershipUnread = setUnreadCount;
      return (
        <OwnershipTransfersContext.Provider
          value={{
            transfers: [],
            loading: false,
            loadError: false,
            pendingCount: 0,
            unreadCount,
            reload: vi.fn(),
            markRead: markRead as unknown as () => Promise<void>,
            onUpdated: () => () => undefined,
          }}
        >
          {children}
        </OwnershipTransfersContext.Provider>
      );
    }

    const renderPanel = (unreadCount: number, value: UnreadContextValue = unreadValue()) => {
      markRead = vi.fn(async () => {
        act(() => setOwnershipUnread(0));
      });
      return renderWith(
        value,
        <OwnershipHost initial={unreadCount}>
          <HeaderActions
            channels={[makeChannel('c1', 'general')]}
            mentionCount={0}
            onOpenOwnershipTransfers={vi.fn()}
            servers={servers}
          />
          <LocationWithSearch />
        </OwnershipHost>,
      );
    };

    function LocationWithSearch() {
      const location = useLocation();
      return <span data-testid="location">{`${location.pathname}${location.search}`}</span>;
    }

    it('lists the unread requests and results with the history texts', async () => {
      const user = userEvent.setup();
      historyItems = [
        notice('t1'),
        notice('t2', { kind: 'accepted', status: 'ACCEPTED', serverId: 's2' }),
        // Leído: no va en "No leídos".
        notice('t3', { read: true, kind: 'rejected', status: 'REJECTED' }),
      ];
      renderPanel(2);

      await user.click(
        screen.getByRole('button', { name: 'Notificaciones, tiene mensajes sin leer' }),
      );
      const panel = screen.getByRole('dialog', { name: 'Notificaciones' });

      expect(await within(panel).findByText('Transferencias de propiedad')).toBeInTheDocument();
      const request = await within(panel).findByRole('link', {
        name: /Bruno te pidió que aceptes la propiedad de Alpha/,
      });
      expect(request).toHaveTextContent('Pendiente');
      expect(request).toHaveAttribute('href', '/servers/s1?ownershipTransfers=open');
      expect(
        within(panel).getByRole('link', { name: /Bruno aceptó la transferencia de Beta/ }),
      ).toHaveAttribute('href', '/servers/s2');
      expect(within(panel).queryByRole('link', { name: /rechazó/ })).toBeNull();
      expect(within(panel).queryByText('No tienes mensajes sin leer.')).toBeNull();
      expect(within(panel).getByRole('button', { name: 'Marcar todo como leído' })).toBeEnabled();
      expect(historyCalls[0]).toContain('types=ownership');
    });

    it('tapping a request opens its server transfers, marks it read and closes the panel', async () => {
      const user = userEvent.setup();
      historyItems = [notice('t1')];
      renderPanel(1);

      await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
      await user.click(await screen.findByRole('link', { name: /te pidió que aceptes/ }));

      expect(markRead).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/servers/s1?ownershipTransfers=open',
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a notice that becomes read (ack, modal, mark all) leaves the list without reloading', async () => {
      const user = userEvent.setup();
      historyItems = [notice('t1')];
      renderPanel(1);
      await user.click(screen.getByRole('button', { name: /Notificaciones/ }));
      const panel = screen.getByRole('dialog', { name: 'Notificaciones' });
      await within(panel).findByRole('link', { name: /te pidió que aceptes/ });
      const calls = historyCalls.length;

      act(() => setOwnershipUnread(0));

      expect(within(panel).queryByRole('link', { name: /te pidió que aceptes/ })).toBeNull();
      expect(within(panel).getByText('No tienes mensajes sin leer.')).toBeInTheDocument();
      expect(historyCalls).toHaveLength(calls);
    });

    it('keeps the empty state when there are only read notices', async () => {
      const user = userEvent.setup();
      historyItems = [notice('t1', { read: true })];
      renderPanel(0);

      await user.click(screen.getByRole('button', { name: 'Notificaciones' }));

      expect(screen.getByText('No tienes mensajes sin leer.')).toBeInTheDocument();
      expect(screen.queryByText('Transferencias de propiedad')).toBeNull();
      expect(screen.getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
      expect(historyCalls).toHaveLength(0);
    });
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

describe('ServerSidebar: a channel adds the unread state of its threads', () => {
  const channels = [makeChannel('c1', 'general'), makeChannel('c2', 'random')];
  const threadOf = (id: string, parentChannelId: string) =>
    ({ ...makeChannel(id, `hilo ${id}`), type: 'THREAD', parentChannelId }) as never;
  /** Entradas sin leer del servidor s1 (los hilos tienen la suya, por id). */
  const entries = (list: Array<[string, number]>): UnreadServer[] => [
    {
      serverId: 's1',
      channels: list.map(([channelId, mentionCount]) => ({
        channelId,
        lastMessageId: 'm',
        lastMessageAt: '2026-11-30T10:00:00.000Z',
        mentionCount,
      })),
    },
  ];
  /** Como UnreadProvider: el canal abierto (activo) no figura. */
  const valueFor = (list: Array<[string, number]>, active: string | null = null) => {
    const visible = list.filter(([id]) => id !== active);
    const byId = new Map(visible);
    return unreadValue({
      unreadByServer: entries(visible),
      isChannelUnread: (id) => byId.has(id),
      channelMentionCount: (id) => byId.get(id) ?? 0,
    });
  };
  const sidebar = (
    <ServerSidebar
      categories={[]}
      channels={channels}
      error={null}
      isLoading={false}
      onCreateChannel={vi.fn()}
      onRetry={vi.fn()}
      server={{ name: 'Alpha' }}
      serverId="s1"
    />
  );
  const general = () => screen.getByRole('link', { name: /general/ });

  beforeEach(() => {
    clearThreadCache();
    vi.spyOn(serversApi, 'getThread').mockImplementation(async (_server, id) => {
      if (id === 't1' || id === 't2') return threadOf(id, 'c1');
      throw new ApiError('thread not found', 404, null);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('mentions in a thread: red counter on its parent with the sum', async () => {
    renderWith(
      valueFor([
        ['t1', 2],
        ['t2', 1],
      ]),
      sidebar,
    );

    expect(await within(general()).findByRole('img', { name: '3 menciones' })).toHaveTextContent(
      '3',
    );
    expect(general()).toHaveAttribute('data-unread');
    expect(screen.getByRole('link', { name: /random/ })).not.toHaveAttribute('data-unread');
  });

  it('only messages in a thread: the parent is unread (bold and dot), without a counter', async () => {
    renderWith(valueFor([['t1', 0]]), sidebar);

    expect(
      await within(general()).findByRole('img', { name: 'tiene mensajes sin leer' }),
    ).toBeInTheDocument();
    expect(general()).toHaveClass('font-semibold');
    expect(within(general()).queryByRole('img', { name: /menci/ })).toBeNull();
  });

  it('the open channel still shows what its threads have, but not its own', async () => {
    renderWith(
      valueFor(
        [
          ['c1', 4],
          ['t1', 2],
        ],
        'c1',
      ),
      sidebar,
      '/servers/s1/channels/c1',
    );
    expect(await within(general()).findByRole('img', { name: '2 menciones' })).toBeInTheDocument();
  });

  it('updates live and drops when the thread is opened or read; one getThread per thread', async () => {
    const { rerender } = renderWith(valueFor([['t1', 1]]), sidebar);
    await within(general()).findByRole('img', { name: '1 mención' });

    const rerenderWith = (value: UnreadContextValue) =>
      rerender(
        <UnreadContext.Provider value={value}>
          <MemoryRouter initialEntries={['/servers/s1']}>
            <Routes>
              <Route path="*" element={sidebar} />
            </Routes>
          </MemoryRouter>
        </UnreadContext.Provider>,
      );
    // Llega otra mención en el mismo hilo.
    rerenderWith(valueFor([['t1', 2]]));
    expect(await within(general()).findByRole('img', { name: '2 menciones' })).toBeInTheDocument();
    // Se abre el hilo (canal activo) y después se lee: ya no suma.
    rerenderWith(valueFor([['t1', 2]], 't1'));
    expect(within(general()).queryByRole('img')).toBeNull();
    expect(general()).not.toHaveAttribute('data-unread');
    expect(serversApi.getThread).toHaveBeenCalledTimes(1);
  });

  it('an unread id that is not a thread (private or deleted channel) is ignored', async () => {
    renderWith(valueFor([['oculto', 3]]), sidebar);
    await vi.waitFor(() => expect(serversApi.getThread).toHaveBeenCalledWith('s1', 'oculto'));
    expect(within(general()).queryByRole('img')).toBeNull();
  });
});

describe('ownership transfers in the header', () => {
  const ownershipValue = (
    overrides: Partial<OwnershipTransfersContextValue> = {},
  ): OwnershipTransfersContextValue => ({
    transfers: [],
    loading: false,
    loadError: false,
    pendingCount: 0,
    unreadCount: 0,
    reload: vi.fn(),
    markRead: vi.fn(async () => undefined),
    onUpdated: () => () => undefined,
    ...overrides,
  });
  const renderHeader = (
    ownership: Partial<OwnershipTransfersContextValue>,
    unread: Partial<UnreadContextValue> = {},
    onOpenOwnershipTransfers = vi.fn(),
  ) =>
    renderWith(
      unreadValue(unread),
      <OwnershipTransfersContext.Provider value={ownershipValue(ownership)}>
        <HeaderActions
          channels={[]}
          mentionCount={0}
          onOpenOwnershipTransfers={onOpenOwnershipTransfers}
          servers={servers}
        />
      </OwnershipTransfersContext.Provider>,
    );

  it('pending requests show a red dot on the transfers button (⇄), like the bell, without a number', async () => {
    const onOpen = vi.fn();
    const { unmount } = renderHeader({ pendingCount: 2 }, {}, onOpen);

    const transfers = screen.getByRole('button', {
      name: 'Transferencias pendientes, tiene solicitudes pendientes',
    });
    const dot = transfers.querySelector('[data-ownership-dot]');
    expect(dot).toHaveClass('bg-danger-500', 'h-2', 'w-2', 'rounded-full');
    expect(transfers).not.toHaveTextContent(/\d/);
    await userEvent.click(transfers);
    expect(onOpen).toHaveBeenCalledOnce();
    unmount();

    // Con muchas, el mismo punto: nunca un número.
    renderHeader({ pendingCount: 12 });
    const many = screen.getByRole('button', {
      name: 'Transferencias pendientes, tiene solicitudes pendientes',
    });
    expect(many.querySelector('[data-ownership-dot]')).not.toBeNull();
    expect(many).not.toHaveTextContent(/\d/);
  });

  it('hides the transfers dot without pending requests', () => {
    renderHeader({ pendingCount: 0 });
    const transfers = screen.getByRole('button', { name: 'Transferencias pendientes' });
    expect(transfers.querySelector('[data-ownership-dot]')).toBeNull();
  });

  it('unread notices light the bell dot without adding to its mentions badge', () => {
    renderHeader({ unreadCount: 3, pendingCount: 0 });

    const bell = screen.getByRole('button', { name: 'Notificaciones, tiene mensajes sin leer' });
    expect(bell.querySelector('[data-unread-dot]')).not.toBeNull();
    expect(bell).not.toHaveTextContent(/\d/);
  });
});
