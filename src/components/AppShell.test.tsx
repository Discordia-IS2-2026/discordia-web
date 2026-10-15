import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { storeSession, removeStoredSession } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';
import { AppShell } from './AppShell';

const auth = vi.hoisted(() => ({
  refreshOrder: null as (() => void) | null,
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
    useServerOrderRealtime: (_serverId: string, refresh: () => void) => { auth.refreshOrder = refresh; },
    // La presencia de voz abre un socket: este test no la ejercita (tiene los suyos propios).
    useVoicePresence: () => ({ presence: {}, isConnected: false }),
    useAuth: () => ({
      user: auth.user,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    }),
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
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="servers/:serverId" element={<LocationProbe />} />
          <Route path="app" element={<LocationProbe />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('server leave flow', () => {
  let leaveStatus: number;
  let listedMembers: Array<{ membershipId: string; userId: string; joinedAt: string }>;
  let pendingTransfers: unknown[];
  let listedChannels: Array<typeof channel>;

  beforeEach(() => {
    auth.user.id = 'member-id';
    server.ownerId = 'owner-id';
    leaveStatus = 200;
    listedMembers = [];
    pendingTransfers = [];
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
      if (url.endsWith('/servers/me')) return jsonResponse({ data: [server] });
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

  it('refreshes shared channel order on focus and realtime notifications without polling', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const timers = vi.spyOn(window, 'setInterval');
    listedChannels = [channel, { ...channel, id: 'channel-2', name: 'second', position: 1 }];
    renderApp();
    await screen.findByRole('link', { name: 'second' });
    const order = () => screen.getAllByRole('link', { name: /^(general|second)$/ })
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

    await user.click(await screen.findByRole('button', { name: /server settings/i }));
    const settings = screen.getByRole('dialog', { name: /server settings/i });
    expect(within(settings).getByRole('button', { name: 'Abandonar servidor' })).toBeVisible();
    expect(
      within(settings).queryByRole('button', { name: /delete server/i }),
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

    await user.click(await screen.findByRole('button', { name: /server settings/i }));
    const settings = screen.getByRole('dialog', { name: /server settings/i });
    expect(within(settings).getByRole('button', { name: /delete server/i })).toBeVisible();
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
    await user.click(screen.getByRole('button', { name: /server settings/i }));
    expect(
      within(screen.getByRole('dialog', { name: /server settings/i })).getByRole('button', {
        name: /delete server/i,
      }),
    ).toBeVisible();
  });

  it('keeps the server and current route when the backend rejects the leave', async () => {
    const user = userEvent.setup();
    leaveStatus = 409;
    renderApp();

    await user.click(await screen.findByRole('button', { name: /server settings/i }));
    const settings = screen.getByRole('dialog', { name: /server settings/i });
    await user.click(within(settings).getByRole('button', { name: 'Abandonar servidor' }));
    const confirmation = screen.getByRole('dialog', { name: 'Abandonar servidor' });
    await user.click(within(confirmation).getByRole('button', { name: 'Abandonar servidor' }));

    expect(
      await within(confirmation).findByText(
        'El owner debe transferir la propiedad o eliminar el servidor antes de abandonarlo.',
      ),
    ).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
    expect(screen.getByRole('link', { name: server.name })).toBeVisible();
  });
});
