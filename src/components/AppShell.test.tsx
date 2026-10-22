import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuthContext,
  storeSession,
  removeStoredSession,
  clearServerPermissionsCache,
} from '@discordia/core';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';
import type * as CoreNamespace from '@discordia/core';
import type { MembershipEventListeners } from '@discordia/core';
import { AppShell } from './AppShell';
import { DirectMessagesPage } from '../pages/DirectMessagesPage';
import { DirectMessagesRealtimeProvider } from '../realtime/DirectMessagesRealtimeProvider';
import { managementContext } from '../test/roleFixtures';

const auth = vi.hoisted(() => ({
  admin: false,
  verifyOrder: vi.fn(),
  refreshOrder: null as (() => void) | null,
  membershipListeners: null as MembershipEventListeners | null,
  user: {
    id: 'member-id',
    name: 'Member',
    email: 'member@discordia.test',
    role: 'user' as const,
    created_at: '2026-01-01T00:00:00.000Z',
  },
}));

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: auth.user,
    isAuthenticated: true,
    login: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
  }),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    useServerOrderAccess: (_serverId: string, ownerId: string) => ({
      canReorder: auth.user.id === ownerId || auth.admin,
      verify: auth.verifyOrder,
    }),
    useServerOrderRealtime: (_serverId: string, refresh: () => void) => {
      auth.refreshOrder = refresh;
    },
    useDirectMessagesRealtime: () => ({
      isConnected: true,
      connectionError: null,
      syncVersion: 0,
      subscribe: () => () => {},
    }),
    useMembershipEvents: (listeners: MembershipEventListeners) => {
      auth.membershipListeners = listeners;
    },
    // La presencia de voz abre un socket: este test no la ejercita (tiene los suyos propios).
    useVoicePresence: () => ({ presence: {}, isConnected: false }),
    useAuth: () => ({
      user: auth.user,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    }),
    useMentionNotifications: () => ({ mentions: [], dismiss: vi.fn(), dismissAll: vi.fn() }),
  };
});

vi.mock('./UserProfileMenu', () => ({ UserProfileMenu: () => null }));

const server = {
  id: 'server-1',
  name: 'Member server',
  iconUrl: null,
  ownerId: 'owner-id',
};

const channel = {
  id: 'channel-1',
  serverId: server.id,
  name: 'general',
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

function renderApp(initialEntry = `/servers/${server.id}`) {
  return render(
    <AuthContext.Provider
      value={{
        user: auth.user,
        accessToken: null,
        isAuthenticated: true,
        login: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }}
    >
      <DirectMessagesRealtimeProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="servers/:serverId" element={<LocationProbe />} />
              <Route path="servers/:serverId/channels/:channelId" element={<LocationProbe />} />
              <Route path="app" element={<LocationProbe />} />
              <Route path="messages/new/:recipientId" element={<LocationProbe />} />
              <Route
                path="messages"
                element={
                  <>
                    <LocationProbe />
                    <DirectMessagesPage />
                  </>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </DirectMessagesRealtimeProvider>
    </AuthContext.Provider>,
  );
}

describe('server leave flow', () => {
  it('opens the messages area from primary navigation', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('link', { name: 'general' });
    expect(document.querySelector('.server-sidebar')).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', {
        name: /Mensajes/,
      }),
    );
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
    expect(document.querySelector('.app-shell')).toHaveClass('direct-messages-mode');
    expect(document.querySelector('.app-shell')).not.toHaveClass('members-panel-open');
    expect(document.querySelector('.server-sidebar')).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: /miembros de/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tus conversaciones privadas' })).toBeVisible();
    expect(screen.queryByPlaceholderText('Search channels...')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: server.name }));
    await screen.findByRole('link', { name: 'general' });
    expect(document.querySelector('.app-shell')).not.toHaveClass('direct-messages-mode');
    expect(document.querySelector('.server-sidebar')).toBeInTheDocument();
  });
  let leaveStatus: number;
  let listedMembers: Array<{ membershipId: string; userId: string; joinedAt: string }>;
  let pendingTransfers: unknown[];
  let listedBans: Array<Record<string, unknown>>;
  let extraServers: Array<typeof server>;
  let listedChannels: Array<typeof channel>;
  let canManagePermissions: boolean;

  it('lets ADMINISTRATOR manage channel overrides and reorder while General and creation remain owner-only', async () => {
    auth.admin = true;
    canManagePermissions = true;
    renderApp();
    const user = userEvent.setup();
    const options = await screen.findByRole('button', { name: 'Opciones de general' });
    expect(screen.getByRole('link', { name: 'general' })).toHaveAttribute('draggable', 'true');
    expect(screen.queryByRole('button', { name: /Crear canal en/ })).not.toBeInTheDocument();
    await user.click(options);
    await user.click(screen.getByRole('menuitem', { name: 'Editar canal' }));
    expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Eliminar canal' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Permisos' }));
    await screen.findByRole('combobox', { name: 'Rol del servidor' });
    expect(
      within(screen.getByRole('group', { name: 'Enviar mensajes' })).getByRole('radio', {
        name: 'Permitir',
      }),
    ).toBeEnabled();
  });

  it('does not expose channel configuration to ordinary members or MANAGE_ROLES alone', async () => {
    renderApp();
    const item = await screen.findByRole('link', { name: 'general' });
    fireEvent.contextMenu(item);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Opciones de general' })).not.toBeInTheDocument();
  });

  it('protects permission drafts before normal server navigation and clears the old channel after confirmed exit', async () => {
    auth.user.id = server.ownerId;
    extraServers = [{ ...server, id: 'server-2', name: 'Otro servidor' }];
    renderApp();
    const user = userEvent.setup();
    fireEvent.contextMenu(await screen.findByRole('link', { name: 'general' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar permisos' }));
    await screen.findByRole('combobox', { name: 'Rol del servidor' });
    await user.click(
      within(screen.getByRole('group', { name: 'Enviar mensajes' })).getByRole('radio', {
        name: 'Denegar',
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await user.click(screen.getByRole('link', { name: 'Otro servidor' }));
    expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    expect(screen.getByRole('dialog', { name: 'Ajustes del canal' })).toBeVisible();
    vi.mocked(window.confirm).mockReturnValue(true);
    await user.click(screen.getByRole('link', { name: 'Otro servidor' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens both owner settings sections and reads overrides without mutating them', async () => {
    auth.user.id = server.ownerId;
    renderApp();
    const user = userEvent.setup();
    const item = await screen.findByRole('link', { name: 'general' });
    fireEvent.contextMenu(item);
    await user.click(screen.getByRole('menuitem', { name: 'Editar permisos' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajustes del canal' });
    expect(within(dialog).getByRole('button', { name: 'Permisos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByText(/vista avanzada todavía no está disponible/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(item).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Opciones de general' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar canal' }));
    expect(screen.getByRole('textbox', { name: 'Nombre del canal' })).toHaveValue('general');
    expect(
      vi
        .mocked(global.fetch)
        .mock.calls.some(([input]) =>
          input.toString().includes('/channels/channel-1/permissions/batch'),
        ),
    ).toBe(false);
  });

  it('closes settings on channel and server navigation; normal clicks still select channels', async () => {
    auth.user.id = server.ownerId;
    extraServers = [{ ...server, id: 'server-2', name: 'Otro servidor' }];
    renderApp();
    const user = userEvent.setup();
    const item = await screen.findByRole('link', { name: 'general' });
    fireEvent.contextMenu(item);
    await user.click(screen.getByRole('menuitem', { name: 'Editar canal' }));
    await user.click(item);
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/servers/${server.id}/channels/${channel.id}`,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.contextMenu(await screen.findByRole('link', { name: 'general' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar permisos' }));
    await user.click(screen.getByRole('link', { name: 'Otro servidor' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens a private chat from a member context menu without requesting ownership transfer', async () => {
    const user = userEvent.setup();
    const recipientId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    listedMembers = [
      {
        membershipId: 'membership-recipient',
        userId: recipientId,
        joinedAt: '2026-09-25T00:00:00.000Z',
      },
    ];
    renderApp();
    const row = (await screen.findByText(recipientId.slice(0, 8))).closest('li')!;
    fireEvent.contextMenu(row);
    expect(
      screen.queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Mandar MD' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/messages/new/${recipientId}`),
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(vi.mocked(global.fetch).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(
      false,
    );
  });

  beforeEach(() => {
    auth.admin = false;
    auth.verifyOrder.mockReset().mockResolvedValue(true);
    clearServerPermissionsCache();
    canManagePermissions = false;
    auth.user.id = 'member-id';
    server.ownerId = 'owner-id';
    leaveStatus = 200;
    listedMembers = [];
    pendingTransfers = [];
    listedBans = [];
    extraServers = [];
    auth.membershipListeners = null;
    listedChannels = [channel];
    storeSession({
      user: auth.user,
      access_token: 'access-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
    });

    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });

    global.fetch = vi.fn(async (input, init) => {
      const url = input.toString();
      if (url.endsWith('/servers/me')) return jsonResponse({ data: [server, ...extraServers] });
      if (url.endsWith(`/servers/${server.id}/roles/management-context`))
        return jsonResponse(managementContext(server.id));
      if (url.endsWith(`/servers/${server.id}/permissions`))
        return jsonResponse({
          serverId: server.id,
          permissions: [],
          canManage: canManagePermissions,
        });
      if (url.endsWith(`/servers/${server.id}/channels/${channel.id}/permissions`))
        return jsonResponse(channelPermissionsSnapshot(channel.id));
      if (url.includes('/direct-conversations?'))
        return jsonResponse({ items: [], nextCursor: null });
      if (url.includes('/direct-messages/blocks/'))
        return jsonResponse({ blocked: false, canSend: true });
      if (url.endsWith(`/servers/${server.id}/channels`)) return jsonResponse(listedChannels);
      if (url.endsWith(`/servers/${server.id}/categories`)) return jsonResponse([]);
      if (url.endsWith(`/servers/${server.id}/members?limit=50`)) {
        return jsonResponse({ data: listedMembers, nextCursor: null });
      }
      if (url.endsWith('/ownership-transfers/me')) {
        return jsonResponse({ data: pendingTransfers });
      }
      if (url.endsWith(`/servers/${server.id}/ownership-transfers`) && init?.method === 'POST') {
        const requestBody = JSON.parse(init.body as string) as { recipientId: string };
        const transfer = {
          id: 'transfer-1',
          serverId: server.id,
          serverName: server.name,
          serverIconUrl: null,
          fromOwnerId: auth.user.id,
          toUserId: requestBody.recipientId,
          status: 'PENDING',
          createdAt: '2026-09-25T00:00:00.000Z',
          resolvedAt: null,
        };
        pendingTransfers = [transfer];
        return jsonResponse(transfer, 201);
      }
      if (url.endsWith(`/servers/${server.id}/bans?limit=50`)) {
        return jsonResponse({ data: listedBans, nextCursor: null });
      }
      const revokeMatch = url.match(new RegExp(`/servers/${server.id}/bans/([^/?]+)$`));
      if (revokeMatch && init?.method === 'DELETE') {
        listedBans = listedBans.filter((ban) => ban.userId !== revokeMatch[1]);
        return new Response(null, { status: 204 });
      }
      if (url.endsWith(`/servers/${server.id}/bans`) && init?.method === 'POST') {
        const requestBody = JSON.parse(init.body as string) as { userId: string; reason?: string };
        listedMembers = listedMembers.filter((member) => member.userId !== requestBody.userId);
        return jsonResponse(
          {
            id: 'ban-1',
            serverId: server.id,
            userId: requestBody.userId,
            bannedBy: auth.user.id,
            reason: requestBody.reason ?? null,
            createdAt: '2026-10-04T00:00:00.000Z',
          },
          201,
        );
      }
      if (url.endsWith(`/servers/${server.id}/members/me`) && init?.method === 'DELETE') {
        return leaveStatus === 200
          ? jsonResponse({ serverId: server.id, leftNow: true })
          : jsonResponse(
              {
                type: 'about:blank',
                title: 'Conflict',
                status: 409,
                detail:
                  'the server owner must transfer ownership or delete the server before leaving',
              },
              409,
            );
      }
      throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${url}`);
    }) as typeof fetch;
  });

  afterEach(() => {
    removeStoredSession();
    vi.restoreAllMocks();
  });

  it.each([true, false])(
    'reordering for a non-owner administrator revalidates access before a write (%s)',
    async (allowed) => {
      auth.admin = true;
      auth.verifyOrder.mockResolvedValue(allowed);
      listedChannels = [channel, { ...channel, id: 'channel-2', name: 'second', position: 1 }];
      const originalFetch = global.fetch;
      const patches: unknown[] = [];
      global.fetch = vi.fn(async (input, init) => {
        if (input.toString().endsWith(`/channels/channel-2`) && init?.method === 'PATCH') {
          patches.push(JSON.parse(init.body as string));
          return jsonResponse({ ...listedChannels[1], position: 0 });
        }
        return originalFetch(input, init);
      });
      renderApp();
      const source = await screen.findByRole('link', { name: 'second' });
      expect(source).toHaveAttribute('draggable', 'true');
      const target = screen.getByRole('link', { name: 'general' }).closest('.channel-row')!;
      const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
      fireEvent.dragStart(source, { dataTransfer });
      fireEvent.drop(target, { dataTransfer });
      await waitFor(() => expect(auth.verifyOrder).toHaveBeenCalledTimes(1));
      if (allowed)
        await waitFor(() => expect(patches).toEqual([{ categoryId: null, position: 0 }]));
      else {
        expect(await screen.findByRole('alert')).toHaveTextContent(
          'No se pudo guardar el nuevo orden.',
        );
        expect(patches).toEqual([]);
      }
    },
  );

  it('opens Roles from the server placeholder inside the existing settings dialog', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: /Canales y roles/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajustes del servidor' });
    expect(within(dialog).getByRole('button', { name: 'Roles' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await within(dialog).findByRole('button', { name: /^Miembros/ });
    expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    await user.click(within(dialog).getByRole('button', { name: 'General' }));
    expect(within(dialog).getByRole('heading', { name: 'Menciones a roles' })).toBeVisible();
  });

  it('refreshes shared channel order on focus and realtime notifications without polling', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const timers = vi.spyOn(window, 'setInterval');
    listedChannels = [channel, { ...channel, id: 'channel-2', name: 'second', position: 1 }];
    renderApp();
    await screen.findByRole('link', { name: 'second' });
    const order = () =>
      screen
        .getAllByRole('link', { name: /^(general|second)$/ })
        .map((link) => link.getAttribute('href')?.split('/').pop());
    expect(order()).toEqual(['channel-1', 'channel-2']);
    listedChannels = [
      { ...channel, id: 'channel-2', name: 'second', position: 0 },
      { ...channel, position: 1 },
    ];
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(order()).toEqual(['channel-2', 'channel-1']));
    listedChannels = [channel, { ...channel, id: 'channel-2', name: 'second', position: 1 }];
    expect(timers.mock.calls.some(([, delay]) => delay === 15000)).toBe(false);
    auth.refreshOrder?.();
    await waitFor(() => expect(order()).toEqual(['channel-1', 'channel-2']));
  });

  it('shows leave only to members and completes the request, state cleanup and navigation', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    const settings = screen.getByRole('dialog', { name: /ajustes del servidor/i });
    expect(within(settings).getByRole('button', { name: 'Abandonar servidor' })).toBeVisible();
    expect(
      within(settings).queryByRole('button', { name: /eliminar servidor/i }),
    ).not.toBeInTheDocument();

    await user.click(within(settings).getByRole('button', { name: 'Abandonar servidor' }));
    const confirmation = screen.getByRole('dialog', { name: 'Abandonar servidor' });
    expect(within(confirmation).getByText(server.name)).toBeVisible();
    await user.click(within(confirmation).getByRole('button', { name: 'Abandonar servidor' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
    expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();

    const leaveCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([input, init]) =>
          input.toString().endsWith(`/servers/${server.id}/members/me`) &&
          init?.method === 'DELETE',
      );
    expect(leaveCall).toBeDefined();
    expect(leaveCall?.[0].toString()).toBe(`http://localhost:3000/servers/${server.id}/members/me`);
    expect(new Headers(leaveCall?.[1]?.headers).get('Authorization')).toBe('Bearer access-token');
  });

  it('does not show the members panel outside a server', async () => {
    renderApp('/app');

    await screen.findByRole('link', { name: server.name });
    expect(screen.queryByRole('complementary', { name: /miembros de/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mostrar miembros/i })).not.toBeInTheDocument();
  });

  it('does not offer leave to the owner', async () => {
    const user = userEvent.setup();
    server.ownerId = auth.user.id;
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    const settings = screen.getByRole('dialog', { name: /ajustes del servidor/i });
    expect(within(settings).getByRole('button', { name: /eliminar servidor/i })).toBeVisible();
    expect(
      within(settings).queryByRole('button', { name: 'Abandonar servidor' }),
    ).not.toBeInTheDocument();
  });

  it('requests ownership transfer for the selected member without changing owner early', async () => {
    const user = userEvent.setup();
    const recipientId = 'recipient-id';
    auth.user.id = 'owner-id';
    server.ownerId = auth.user.id;
    listedMembers = [
      {
        membershipId: 'membership-owner',
        userId: auth.user.id,
        joinedAt: '2026-09-25T00:00:00.000Z',
      },
      {
        membershipId: 'membership-recipient',
        userId: recipientId,
        joinedAt: '2026-09-25T00:00:01.000Z',
      },
    ];
    renderApp();

    const recipientRow = (await screen.findByText(recipientId.slice(0, 8))).closest('li')!;
    fireEvent.contextMenu(recipientRow, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole('menuitem', { name: 'Transferir propiedad' }));
    const requestDialog = screen.getByRole('dialog', { name: 'Transferir propiedad' });
    expect(within(requestDialog).getByText(recipientId)).toBeVisible();
    await user.click(
      within(requestDialog).getByRole('button', { name: 'Solicitar transferencia' }),
    );

    const pendingDialog = await screen.findByRole('dialog', {
      name: 'Transferencias del servidor',
    });
    const requestCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([input, init]) =>
          input.toString().endsWith(`/servers/${server.id}/ownership-transfers`) &&
          init?.method === 'POST',
      );
    expect(JSON.parse(requestCall?.[1]?.body as string)).toEqual({ recipientId });

    await user.click(within(pendingDialog).getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByRole('button', { name: /ajustes del servidor/i }));
    expect(
      within(screen.getByRole('dialog', { name: /ajustes del servidor/i })).getByRole('button', {
        name: /eliminar servidor/i,
      }),
    ).toBeVisible();
  });

  it('bans the selected member and refreshes the members list', async () => {
    const user = userEvent.setup();
    const bannedId = 'banned-member-id';
    auth.user.id = 'owner-id';
    server.ownerId = auth.user.id;
    listedMembers = [
      {
        membershipId: 'membership-owner',
        userId: auth.user.id,
        joinedAt: '2026-09-25T00:00:00.000Z',
      },
      {
        membershipId: 'membership-banned',
        userId: bannedId,
        joinedAt: '2026-09-25T00:00:01.000Z',
      },
    ];
    renderApp();

    const bannedRow = (await screen.findByText(bannedId.slice(0, 8))).closest('li')!;
    fireEvent.contextMenu(bannedRow, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole('menuitem', { name: 'Vetar miembro' }));
    const banDialog = screen.getByRole('dialog', { name: 'Vetar miembro' });
    await user.type(within(banDialog).getByLabelText('Motivo (opcional)'), '  spam  ');
    await user.click(within(banDialog).getByRole('button', { name: 'Vetar' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Vetar miembro' })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.queryByText(bannedId.slice(0, 8))).not.toBeInTheDocument());
    const banCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([input, init]) =>
          input.toString().endsWith(`/servers/${server.id}/bans`) && init?.method === 'POST',
      );
    expect(JSON.parse(banCall?.[1]?.body as string)).toEqual({ userId: bannedId, reason: 'spam' });
  });

  it('does not offer ban actions to regular members', async () => {
    listedMembers = [
      {
        membershipId: 'membership-owner',
        userId: 'owner-id',
        joinedAt: '2026-09-25T00:00:00.000Z',
      },
      {
        membershipId: 'membership-other',
        userId: 'other-member-id',
        joinedAt: '2026-09-25T00:00:01.000Z',
      },
    ];
    renderApp();

    fireEvent.contextMenu((await screen.findByText('other-me')).closest('li')!);
    expect(screen.queryByRole('menuitem', { name: 'Vetar miembro' })).not.toBeInTheDocument();
  });

  it('lets the owner revoke a ban from server settings', async () => {
    const user = userEvent.setup();
    const bannedId = 'banned-member-id';
    auth.user.id = 'owner-id';
    server.ownerId = auth.user.id;
    listedBans = [
      {
        id: 'ban-1',
        serverId: server.id,
        userId: bannedId,
        bannedBy: auth.user.id,
        reason: 'spam',
        createdAt: '2026-10-04T00:00:00.000Z',
      },
    ];
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    await user.click(screen.getByRole('button', { name: 'Ver vetados' }));
    const bansDialog = await screen.findByRole('dialog', { name: `Vetos de ${server.name}` });
    await user.click(
      await within(bansDialog).findByRole('button', {
        name: `Levantar veto de ${bannedId.slice(0, 8)}`,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Levantar veto' }));

    expect(await screen.findByText('No hay usuarios vetados.')).toBeVisible();
    expect(
      vi
        .mocked(global.fetch)
        .mock.calls.some(
          ([input, init]) =>
            input.toString().endsWith(`/servers/${server.id}/bans/${bannedId}`) &&
            init?.method === 'DELETE',
        ),
    ).toBe(true);
  });

  it('does not show the bans section to regular members', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    expect(screen.queryByRole('button', { name: 'Ver vetados' })).not.toBeInTheDocument();
  });

  describe('live membership events from the notifications socket', () => {
    const emitRevoked = (serverId: string, reason: string) =>
      act(() =>
        auth.membershipListeners!.onRevoked!({
          serverId,
          reason,
          revokedAt: '2026-10-15T00:00:00.000Z',
        }),
      );

    it('removes the open server, leaves it and shows a notice when the user is banned', async () => {
      const user = userEvent.setup();
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);

      emitRevoked(server.id, 'BANNED');

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
      expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
      expect(screen.getByText(`Fuiste vetado de ${server.name}.`)).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
      expect(screen.queryByText(/Fuiste vetado/)).not.toBeInTheDocument();
    });

    it('a server deleted by the staff disappears, the user is taken out and gets a notice', async () => {
      const user = userEvent.setup();
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);

      act(() => auth.membershipListeners!.onServerDeleted!({ serverId: server.id }));

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
      // A diferencia de la suspensión, no queda en la lista: ya no existe.
      expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
      expect(screen.queryByText(`${server.name} (suspendido)`)).not.toBeInTheDocument();
      expect(screen.getByText(`${server.name} fue eliminado.`)).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
      expect(screen.queryByText(/fue eliminado/)).not.toBeInTheDocument();
    });

    it('a server.deleted for a server that is no longer listed shows no notice', async () => {
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();

      act(() => auth.membershipListeners!.onServerDeleted!({ serverId: 'otro-servidor' }));

      expect(screen.queryByText(/fue eliminado/)).not.toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    });

    it('a suspended server stays listed but disabled, the user is taken out and gets it back on reactivation', async () => {
      const user = userEvent.setup();
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();

      act(() => auth.membershipListeners!.onServerSuspended!({ serverId: server.id }));

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
      expect(
        screen.getByText(`${server.name} está suspendido por el staff de Discordia.`),
      ).toBeVisible();
      // Sigue siendo miembro: aparece, marcado, pero sin enlace.
      expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
      expect(
        screen.getByText(`${server.name} (suspendido)`).closest('.server-button'),
      ).toHaveAttribute('aria-disabled', 'true');

      act(() => auth.membershipListeners!.onServerReactivated!({ serverId: server.id }));

      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      expect(screen.getByText(`${server.name} volvió a estar disponible.`)).toBeVisible();
      await user.click(screen.getByRole('link', { name: server.name }));
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    });

    it('a 403 "server is suspended" from servers also takes the user out (socket fallback)', async () => {
      const original = global.fetch;
      global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        input.toString().endsWith(`/servers/${server.id}/channels`)
          ? jsonResponse({ status: 403, detail: 'server is suspended' }, 403)
          : original(input, init),
      ) as typeof fetch;
      renderApp();

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
      expect(
        screen.getByText('Este servidor está suspendido por el staff de Discordia.'),
      ).toBeVisible();
    });

    it('the background refresh triggered by realtime also detects the suspension', async () => {
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      const original = global.fetch;
      global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        input.toString().endsWith(`/servers/${server.id}/channels`)
          ? jsonResponse({ status: 403, detail: 'server is suspended' }, 403)
          : original(input, init),
      ) as typeof fetch;

      await act(async () => auth.refreshOrder!());

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app'));
    });

    it('removes another server without a notice when the membership was left elsewhere', async () => {
      const otherServer = { ...server, id: 'server-2', name: 'Other server' };
      extraServers = [otherServer];
      renderApp();
      expect(await screen.findByRole('link', { name: otherServer.name })).toBeVisible();

      emitRevoked(otherServer.id, 'LEFT');

      await waitFor(() =>
        expect(screen.queryByRole('link', { name: otherServer.name })).not.toBeInTheDocument(),
      );
      expect(screen.getByRole('link', { name: server.name })).toBeVisible();
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
      expect(screen.queryByText(/Fuiste vetado/)).not.toBeInTheDocument();
    });

    it('refreshes the members list when another member is removed', async () => {
      const removedId = 'removed-member-id';
      listedMembers = [
        {
          membershipId: 'membership-owner',
          userId: 'owner-id',
          joinedAt: '2026-09-25T00:00:00.000Z',
        },
        {
          membershipId: 'membership-removed',
          userId: removedId,
          joinedAt: '2026-09-25T00:00:01.000Z',
        },
      ];
      renderApp();
      expect(await screen.findByText(removedId.slice(0, 8))).toBeVisible();
      const membersCalls = () =>
        vi
          .mocked(global.fetch)
          .mock.calls.filter(([input]) =>
            input.toString().endsWith(`/servers/${server.id}/members?limit=50`),
          ).length;
      const callsBefore = membersCalls();

      act(() =>
        auth.membershipListeners!.onMemberRemoved!({
          serverId: server.id,
          userId: auth.user.id,
          reason: 'BANNED',
        }),
      );
      expect(membersCalls()).toBe(callsBefore);

      listedMembers = listedMembers.filter((member) => member.userId !== removedId);
      act(() =>
        auth.membershipListeners!.onMemberRemoved!({
          serverId: server.id,
          userId: removedId,
          reason: 'BANNED',
        }),
      );

      await waitFor(() =>
        expect(screen.queryByText(removedId.slice(0, 8))).not.toBeInTheDocument(),
      );
      expect(membersCalls()).toBe(callsBefore + 1);
    });

    it('refreshes the members list when someone joins the open server', async () => {
      const joinedId = 'joined-member-id';
      listedMembers = [
        {
          membershipId: 'membership-owner',
          userId: 'owner-id',
          joinedAt: '2026-09-25T00:00:00.000Z',
        },
      ];
      renderApp();
      await waitFor(() => expect(auth.membershipListeners).not.toBeNull());
      expect(await screen.findByText('owner-id')).toBeVisible();
      expect(screen.queryByText(joinedId.slice(0, 8))).not.toBeInTheDocument();

      listedMembers = [
        ...listedMembers,
        {
          membershipId: 'membership-joined',
          userId: joinedId,
          joinedAt: '2026-09-25T00:00:02.000Z',
        },
      ];
      act(() =>
        auth.membershipListeners!.onMemberAdded!({ serverId: server.id, userId: joinedId }),
      );

      expect(await screen.findByText(joinedId.slice(0, 8))).toBeVisible();
    });

    it('ignores member.added for a server that is not open', async () => {
      renderApp();
      await screen.findByRole('link', { name: server.name });
      await waitFor(() => expect(auth.membershipListeners).not.toBeNull());
      const fetchCalls = vi.mocked(global.fetch).mock.calls.length;

      act(() => auth.membershipListeners!.onMemberAdded!({ serverId: 'server-2', userId: 'x' }));

      expect(vi.mocked(global.fetch).mock.calls.length).toBe(fetchCalls);
    });

    it('ignores member.removed for a server that is not open', async () => {
      renderApp();
      await screen.findByRole('link', { name: server.name });
      await waitFor(() => expect(auth.membershipListeners).not.toBeNull());
      const fetchCalls = vi.mocked(global.fetch).mock.calls.length;

      act(() =>
        auth.membershipListeners!.onMemberRemoved!({
          serverId: 'server-2',
          userId: 'someone',
          reason: 'LEFT',
        }),
      );

      expect(vi.mocked(global.fetch).mock.calls.length).toBe(fetchCalls);
    });
  });

  it('keeps the server and current route when the backend rejects the leave', async () => {
    const user = userEvent.setup();
    leaveStatus = 409;
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    const settings = screen.getByRole('dialog', { name: /ajustes del servidor/i });
    await user.click(within(settings).getByRole('button', { name: 'Abandonar servidor' }));
    const confirmation = screen.getByRole('dialog', { name: 'Abandonar servidor' });
    await user.click(within(confirmation).getByRole('button', { name: 'Abandonar servidor' }));

    expect(
      await within(confirmation).findByText(
        'El propietario debe transferir la propiedad o eliminar el servidor antes de abandonarlo.',
      ),
    ).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    expect(screen.getByRole('link', { name: server.name })).toBeVisible();
  });
});
