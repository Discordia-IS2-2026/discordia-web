import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuthContext,
  storeSession,
  removeStoredSession,
  clearServerPermissionsCache,
  messagesApi,
  serversApi,
  usersApi,
  ApiError,
  clearThreadCache,
  clearUserProfilesCache,
} from '@discordia/core';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';
import type * as CoreNamespace from '@discordia/core';
import type { MembershipEventListeners, ServerSummary, ServerUpdatedEvent } from '@discordia/core';
import { AppShell } from './AppShell';
import { AccountSettingsLayout } from '../features/settings/AccountSettingsLayout';
import { DirectMessagesPage } from '../pages/DirectMessagesPage';
import { DirectMessagesRealtimeProvider } from '../realtime/DirectMessagesRealtimeProvider';
import { managementContext } from '../test/roleFixtures';
import { useAppShell } from '../hooks/useAppShell';
import { ServerPage } from '../pages/ServerPage';

const profileNameOf = (id: string) =>
  `Persona ${[...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0)}`;

const auth = vi.hoisted(() => ({
  admin: false,
  verifyOrder: vi.fn(),
  refreshOrder: null as (() => void) | null,
  membershipListeners: null as MembershipEventListeners | null,
  serverUpdated: null as ((event: ServerUpdatedEvent) => void) | null,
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
    // server.updated del socket: el hook real está probado en core; acá se dispara a mano
    // con la misma regla (applyServerUpdate) sobre la lista de AppShell.
    useServerUpdates: (
      setServers: (update: (current: ServerSummary[]) => ServerSummary[]) => void,
    ) => {
      auth.serverUpdated = (event) =>
        setServers((current) => actual.applyServerUpdate(current, event));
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
  type: 'TEXT' as const,
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function LocationProbe({ accessProbe = false }: { accessProbe?: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { onChannelAccessDenied } = useAppShell();
  return (
    <>
      <span data-testid="location">{location.pathname}</span>
      <span data-testid="location-search">{location.search}</span>
      {accessProbe && (
        <>
          <button onClick={() => onChannelAccessDenied?.(server.id, channel.id)}>
            Simular rechazo de historial
          </button>
          <button onClick={() => navigate(`/servers/${server.id}/channels/${channel.id}`)}>
            Abrir URL del canal
          </button>
        </>
      )}
    </>
  );
}

function renderApp(
  initialEntry = `/servers/${server.id}`,
  accessProbe = false,
  channelPage = false,
) {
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
              <Route
                path="servers/:serverId"
                element={
                  <>
                    <LocationProbe accessProbe={accessProbe} />
                    {channelPage && <ServerPage />}
                  </>
                }
              />
              <Route
                path="servers/:serverId/channels/:channelId"
                element={
                  <>
                    <LocationProbe accessProbe={accessProbe} />
                    {channelPage && <ServerPage />}
                  </>
                }
              />
              <Route
                path="servers/:serverId/settings/:tab"
                element={
                  <>
                    <LocationProbe accessProbe={accessProbe} />
                    {channelPage && <ServerPage />}
                  </>
                }
              />
              <Route path="messages/new/:recipientId" element={<LocationProbe />} />
              <Route element={<AccountSettingsLayout />}>
                <Route
                  path="settings/security"
                  element={
                    <>
                      <LocationProbe />
                      <p>Página de seguridad</p>
                    </>
                  }
                />
              </Route>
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
  it('hides a confirmed inaccessible channel, leaves its route and prevents reopening it after a list refresh', async () => {
    renderApp(`/servers/${server.id}/channels/${channel.id}`, true);
    await screen.findByRole('link', { name: channel.name });
    listedChannels = [];
    fireEvent.click(screen.getByRole('button', { name: 'Simular rechazo de historial' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(`/servers/${server.id}`),
    );
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();
    expect(screen.getByText('No tenés permiso para ver este canal.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir URL del canal' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(`/servers/${server.id}`),
    );
    await act(async () => {
      auth.refreshOrder?.();
    });
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();
  });
  it('opens the messages area from the server rail', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('link', { name: 'general' });
    expect(document.querySelector('[data-server-sidebar]')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /^Mensajes directos/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
    const shell = document.querySelector('[data-mode]');
    expect(shell).toHaveAttribute('data-mode', 'direct');
    expect(shell).not.toHaveAttribute('data-members-open');
    expect(document.querySelector('[data-server-sidebar]')).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: /miembros de/i })).not.toBeInTheDocument();
    // Sin conversación abierta, en escritorio se ven los Amigos (US Amigos).
    expect(screen.getByRole('region', { name: 'Amigos' })).toBeVisible();
    expect(screen.queryByPlaceholderText('Search channels...')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: server.name }));
    await screen.findByRole('link', { name: 'general' });
    expect(document.querySelector('[data-mode]')).toHaveAttribute('data-mode', 'server');
    expect(document.querySelector('[data-server-sidebar]')).toBeInTheDocument();
  });
  let leaveStatus: number;
  let listedMembers: Array<{ membershipId: string; userId: string; joinedAt: string }>;
  let pendingTransfers: unknown[];
  let listedBans: Array<Record<string, unknown>>;
  let extraServers: Array<typeof server>;
  let listedChannels: Array<typeof channel>;
  let canManagePermissions: boolean;

  const confirmedMessage = {
    messageId: 'confirmed-message',
    channelId: channel.id,
    authorId: 'sender',
    content: 'Historial autorizado',
    mentions: [],
    edited: false,
    deleted: false,
    createdAt: '2026-10-23T12:00:00Z',
    reactionsCount: 0,
  };
  const prepareConversation = () => {
    vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [confirmedMessage],
      nextCursor: null,
      prevCursor: null,
    });
    vi.spyOn(messagesApi, 'send').mockResolvedValue({
      ...confirmedMessage,
      messageId: 'sent-message',
      authorId: auth.user.id,
    });
    vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
      { id: 'sender', name: 'Autor', avatar_url: null },
    ]);
  };
  const inputDraft = (text: string) => {
    const editor = screen.getByRole('textbox', { name: 'Mensaje para #general' });
    editor.textContent = text;
    fireEvent.input(editor);
    return editor;
  };

  it('blocks a visible read-only channel before its first send, without hiding history', async () => {
    prepareConversation();
    listedChannels = [{ ...channel, effectivePermissions: ['VIEW_CHANNEL'] }];
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    const editor = inputDraft('Texto local');
    expect(editor).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general');
    expect(editor).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    fireEvent.keyDown(editor, { key: 'Enter' });
    fireEvent.submit(editor.closest('form')!);
    expect(messagesApi.send).not.toHaveBeenCalled();
  });

  it('los ajustes del servidor no redirigen al canal predeterminado', async () => {
    prepareConversation();
    auth.user.id = server.ownerId;
    vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
    renderApp(`/servers/${server.id}/settings/general`, false, true);

    await screen.findByRole('link', { name: 'general' });
    await new Promise((done) => setTimeout(done, 100));

    expect(screen.getByTestId('location').textContent).toBe(
      `/servers/${server.id}/settings/general`,
    );
  });

  it('does not open history while initial navigation is unknown and redirects an absent URL to the default channel after a valid snapshot', async () => {
    prepareConversation();
    let resolve!: (channels: typeof listedChannels) => void;
    vi.spyOn(serversApi, 'listChannels').mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderApp(`/servers/${server.id}/channels/private-channel`, false, true);
    expect(messagesApi.getHistory).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: /Mensaje para/ })).not.toBeInTheDocument();
    await act(async () => resolve([channel]));
    // Sale del canal ausente al servidor, que abre su canal predeterminado (#general).
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        `/servers/${server.id}/channels/${channel.id}`,
      ),
    );
    expect(
      vi.mocked(messagesApi.getHistory).mock.calls.some((call) => call.includes('private-channel')),
    ).toBe(false);
    expect(screen.queryByRole('link', { name: 'private-channel' })).not.toBeInTheDocument();
  });

  // Producción: Historial → mención en un hilo de #general terminaba en
  // /servers/S/channels/<general> sin ?thread=: AppShell sacaba al servidor (el id
  // del hilo no está en la lista) antes de que ThreadRedirect resolviera el hilo.
  it('a thread id in the URL (notification, push, search) opens its parent with the thread, not the default channel', async () => {
    prepareConversation();
    clearThreadCache();
    vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
    vi.spyOn(serversApi, 'listThreads').mockResolvedValue([]);
    // Como en producción, getThread tarda (una consulta real): se resuelve a mano
    // después de que la lista de canales ya llegó.
    let resolveThread!: (thread: never) => void;
    const getThread = vi.spyOn(serversApi, 'getThread').mockReturnValue(
      new Promise((done) => {
        resolveThread = done;
      }),
    );

    renderApp(`/servers/${server.id}/channels/thread-1?threadMessage=m1`, false, true);

    await waitFor(() => expect(getThread).toHaveBeenCalled());
    await act(async () => {
      await new Promise((done) => setTimeout(done, 50));
    });
    await act(async () =>
      resolveThread({
        ...channel,
        id: 'thread-1',
        name: 'Plan',
        type: 'THREAD',
        parentChannelId: channel.id,
      } as never),
    );

    await waitFor(
      () =>
        expect(screen.getByTestId('location-search').textContent).toBe(
          '?thread=thread-1&threadMessage=m1',
        ),
      { timeout: 3000 },
    );
    expect(screen.getByTestId('location').textContent).toBe(
      `/servers/${server.id}/channels/${channel.id}`,
    );
    // AppShell y ThreadRedirect comparten la consulta.
    expect(getThread).toHaveBeenCalledTimes(1);
  });

  it('an absent id that getThread confirms is not a thread still leaves to the default channel', async () => {
    prepareConversation();
    clearThreadCache();
    vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
    vi.spyOn(serversApi, 'getThread').mockRejectedValue(new ApiError('not found', 404, null));

    renderApp(`/servers/${server.id}/channels/deleted-channel`, false, true);

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        `/servers/${server.id}/channels/${channel.id}`,
      ),
    );
    expect(screen.getByTestId('location-search').textContent).toBe('');
  });

  it('updates SEND_MESSAGES on foreground, preserves the draft through network errors, and removes revoked history', async () => {
    prepareConversation();
    const list = vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    const editor = inputDraft('Conservar este borrador');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
    list.mockRejectedValueOnce(new Error('offline'));
    fireEvent(window, new Event('focus'));
    await screen.findByText('No se pudieron cargar los canales y las categorías.');
    expect(screen.getByTestId('location').textContent).toBe(
      `/servers/${server.id}/channels/${channel.id}`,
    );
    expect(screen.getByText(confirmedMessage.content)).toBeInTheDocument();
    expect(editor).toHaveTextContent('Conservar este borrador');
    expect(screen.getByRole('link', { name: channel.name })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    list.mockResolvedValue([{ ...channel, effectivePermissions: ['VIEW_CHANNEL'] }]);
    fireEvent(window, new Event('focus'));
    await waitFor(() =>
      expect(editor).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general'),
    );
    expect(editor).toHaveTextContent('Conservar este borrador');
    list.mockResolvedValue([channel]);
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled());
    expect(editor).toHaveTextContent('Conservar este borrador');
    list.mockResolvedValue([]);
    fireEvent(window, new Event('focus'));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(`/servers/${server.id}`),
    );
    expect(screen.queryByText(confirmedMessage.content)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();
  });

  it('retains the composer during a pending same-channel snapshot and applies a later revocation', async () => {
    prepareConversation();
    let resolve!: (channels: typeof listedChannels) => void;
    const list = vi
      .spyOn(serversApi, 'listChannels')
      .mockResolvedValueOnce([channel])
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    const input = inputDraft('Borrador durante revalidación');
    fireEvent(window, new Event('focus'));
    fireEvent(document, new Event('visibilitychange'));
    expect(list).toHaveBeenCalledTimes(2);
    expect(input).toHaveAttribute('contenteditable', 'true');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
    expect(
      screen.queryByText('El envío está deshabilitado hasta comprobar el acceso al canal.'),
    ).toBeNull();
    await act(async () => resolve([{ ...channel, effectivePermissions: ['VIEW_CHANNEL'] }]));
    expect(screen.getByRole('textbox', { name: 'Mensaje para #general' })).toBe(input);
    expect(input).toHaveTextContent('Borrador durante revalidación');
    expect(input).toHaveAttribute('contenteditable', 'false');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  });

  it('fences a pre-403 snapshot, blocks retries, and releases the latch only after a fresh post-denial grant', async () => {
    prepareConversation();
    let oldSnapshot!: (channels: typeof listedChannels) => void;
    let postDenialSnapshot!: (channels: typeof listedChannels) => void;
    let rejectSend!: (error: unknown) => void;
    const list = vi
      .spyOn(serversApi, 'listChannels')
      .mockResolvedValueOnce([channel])
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            oldSnapshot = done;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            postDenialSnapshot = done;
          }),
      )
      .mockResolvedValue([channel]);
    vi.mocked(messagesApi.send)
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectSend = reject;
          }),
      );
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    inputDraft('Mensaje fallido anterior');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    inputDraft('Borrador denegado');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await act(async () =>
      rejectSend(new ApiError('forbidden', 403, { error: { code: 'forbidden' } })),
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3));
    await act(async () => oldSnapshot([channel]));
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(retry).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Mensaje para #general' })).toHaveTextContent(
      'Borrador denegado',
    );
    await act(async () =>
      postDenialSnapshot([{ ...channel, effectivePermissions: ['VIEW_CHANNEL'] }]),
    );
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    fireEvent.click(retry);
    expect(messagesApi.send).toHaveBeenCalledTimes(2);
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled());
    expect(messagesApi.send).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('textbox', { name: 'Mensaje para #general' })).toHaveTextContent(
      'Borrador denegado',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(messagesApi.send).toHaveBeenCalledTimes(3));
  });

  it('refreshes access after local administrative permission writes without a new realtime architecture', async () => {
    prepareConversation();
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    const editor = inputDraft('Borrador');
    listedChannels = [{ ...channel, effectivePermissions: ['VIEW_CHANNEL'] }];
    await act(async () => {
      await serversApi.updateDefaultPermissions(server.id, ['VIEW_CHANNEL']);
    });
    await waitFor(() =>
      expect(editor).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general'),
    );
    expect(editor).toHaveTextContent('Borrador');
  });

  it('does not leave a recovery error when an administrative refresh supersedes a foreground request', async () => {
    prepareConversation();
    let resolveOld!: (channels: typeof listedChannels) => void;
    const list = vi
      .spyOn(serversApi, 'listChannels')
      .mockResolvedValueOnce([channel])
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolveOld = done;
          }),
      )
      .mockResolvedValue([channel]);
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    const editor = inputDraft('Conservar');
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await act(async () => {
      await serversApi.updateDefaultPermissions(server.id, ['VIEW_CHANNEL', 'SEND_MESSAGES']);
    });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3));
    await act(async () => resolveOld([channel]));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled());
    expect(
      screen.queryByRole('button', { name: 'Reintentar comprobación' }),
    ).not.toBeInTheDocument();
    expect(editor).toHaveTextContent('Conservar');
  });

  it('discards private history on an explicit server access denial, unlike a network failure', async () => {
    prepareConversation();
    const list = vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    await screen.findByText(confirmedMessage.content);
    list.mockRejectedValue(new ApiError('forbidden', 403, null));
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/messages'));
    expect(screen.queryByText(confirmedMessage.content)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();
  });

  it('ignores a late snapshot from the previous server and opens only a channel in the current snapshot', async () => {
    prepareConversation();
    const other = { ...server, id: 'other-server', name: 'Otro servidor' };
    const otherChannel = {
      ...channel,
      id: 'other-channel',
      serverId: other.id,
      name: 'otro',
      effectivePermissions: ['VIEW_CHANNEL'],
    };
    extraServers = [other];
    let resolveOld!: (channels: typeof listedChannels) => void;
    vi.spyOn(serversApi, 'listChannels').mockImplementation((id) =>
      id === server.id
        ? new Promise((done) => {
            resolveOld = done;
          })
        : Promise.resolve([otherChannel]),
    );
    vi.spyOn(serversApi, 'listCategories').mockResolvedValue([]);
    renderApp(`/servers/${server.id}/channels/${channel.id}`, false, true);
    expect(messagesApi.getHistory).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('link', { name: other.name }));
    await screen.findByRole('link', { name: otherChannel.name });
    await act(async () => resolveOld([channel]));
    expect(screen.queryByRole('link', { name: channel.name })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: otherChannel.name }));
    await screen.findByText(confirmedMessage.content);
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(messagesApi.getHistory).not.toHaveBeenCalledWith(
      channel.id,
      expect.anything(),
      expect.anything(),
    );
  });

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
    // Solo las opciones de notificación, que son de cada miembro.
    expect(screen.getByRole('menu', { name: 'Opciones de general' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Editar canal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Editar permisos' })).not.toBeInTheDocument();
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
    const row = (await screen.findByText(profileNameOf(recipientId))).closest('li')!;
    fireEvent.contextMenu(row);
    expect(
      screen.queryByRole('menuitem', { name: 'Transferir propiedad' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Mandar MD' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/messages/new/${recipientId}`),
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // The badge batch is a read-only POST; opening a DM must still perform no
    // ownership transfer, conversation creation or other mutating POST.
    expect(
      vi
        .mocked(global.fetch)
        .mock.calls.some(
          ([input, init]) =>
            init?.method === 'POST' && !input.toString().endsWith('/billing/users/premium-badges'),
        ),
    ).toBe(false);
  });

  beforeEach(() => {
    auth.admin = false;
    auth.verifyOrder.mockReset().mockResolvedValue(true);
    clearServerPermissionsCache();
    clearUserProfilesCache();
    canManagePermissions = false;
    auth.user.id = 'member-id';
    server.ownerId = 'owner-id';
    leaveStatus = 200;
    listedMembers = [];
    pendingTransfers = [];
    listedBans = [];
    extraServers = [];
    auth.membershipListeners = null;
    auth.serverUpdated = null;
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
      if (url.includes('/users?ids=')) {
        const ids = new URL(url).searchParams.get('ids')!.split(',');
        return jsonResponse(ids.map((id) => ({ id, name: profileNameOf(id), avatar_url: null })));
      }
      if (url.endsWith('/billing/users/premium-badges') && init?.method === 'POST') {
        const { userIds } = JSON.parse(init.body as string) as { userIds: string[] };
        return jsonResponse({ data: userIds.map((userId) => ({ userId, premium: false })) });
      }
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
      const kickMatch = url.match(new RegExp(`/servers/${server.id}/members/(membership-[^/?]+)$`));
      if (kickMatch && init?.method === 'DELETE') {
        listedMembers = listedMembers.filter((member) => member.membershipId !== kickMatch[1]);
        return new Response(null, { status: 204 });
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
    // Desmontar antes de borrar la sesión: un pedido que llega tarde (p. ej. /servers/me)
    // no debe montar componentes que vuelvan a pedir datos sin sesión.
    cleanup();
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
      const target = screen.getByRole('link', { name: 'general' }).closest('[data-channel-row]')!;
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

  it('opens Roles from the server placeholder in the administration panel, with its own URL', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: /Canales y roles/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Administrar servidor' });
    expect(within(dialog).getByRole('tab', { name: 'Roles' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await within(dialog).findByRole('button', { name: /^Miembros/ });
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/servers/${server.id}/settings/roles`,
    );
    await user.click(within(dialog).getByRole('tab', { name: 'General' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/servers/${server.id}/settings/general`,
    );
    expect(within(dialog).getByRole('heading', { name: 'Menciones a roles' })).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar administración' }));
    expect(screen.queryByRole('dialog', { name: 'Administrar servidor' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);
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
    const settings = await screen.findByRole('dialog', { name: 'Administrar servidor' });
    expect(within(settings).getByRole('button', { name: 'Abandonar servidor' })).toBeVisible();
    expect(
      within(settings).queryByRole('button', { name: /eliminar servidor/i }),
    ).not.toBeInTheDocument();

    await user.click(within(settings).getByRole('button', { name: 'Abandonar servidor' }));
    const confirmation = screen.getByRole('dialog', { name: 'Abandonar servidor' });
    expect(within(confirmation).getByText(server.name)).toBeVisible();
    await user.click(within(confirmation).getByRole('button', { name: 'Abandonar servidor' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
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

  it('account settings open full screen over the shell and the X goes back to the server', async () => {
    const user = userEvent.setup();
    renderApp(`/servers/${server.id}/channels/${channel.id}`);
    await screen.findByRole('link', { name: 'general' });

    await user.click(screen.getByRole('button', { name: 'Ajustes de la cuenta' }));

    const settings = await screen.findByRole('dialog', { name: 'Ajustes de la cuenta' });
    expect(within(settings).getByText('Página de seguridad')).toBeInTheDocument();
    expect(within(settings).getByRole('tab', { name: 'Seguridad' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(within(settings).getByRole('button', { name: 'Cerrar ajustes de la cuenta' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/servers/${server.id}/channels/${channel.id}`,
      ),
    );
    expect(screen.queryByRole('dialog', { name: 'Ajustes de la cuenta' })).toBeNull();
  });

  it('does not show the members panel outside a server', async () => {
    renderApp('/messages');

    await screen.findByRole('link', { name: server.name });
    expect(screen.queryByRole('complementary', { name: /miembros de/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mostrar miembros/i })).not.toBeInTheDocument();
  });

  it('does not offer leave to the owner', async () => {
    const user = userEvent.setup();
    server.ownerId = auth.user.id;
    renderApp();

    await user.click(await screen.findByRole('button', { name: /ajustes del servidor/i }));
    const settings = await screen.findByRole('dialog', { name: 'Administrar servidor' });
    expect(within(settings).getByRole('button', { name: /eliminar servidor/i })).toBeVisible();
    expect(
      within(settings).queryByRole('button', { name: 'Abandonar servidor' }),
    ).not.toBeInTheDocument();
  });

  it('?ownershipTransfers=open (push or history) opens the server transfers and drops the param', async () => {
    pendingTransfers = [
      {
        id: 'transfer-in',
        serverId: server.id,
        serverName: server.name,
        serverIconUrl: null,
        fromOwnerId: 'owner-id',
        toUserId: auth.user.id,
        status: 'PENDING',
        createdAt: '2026-12-05T00:00:00.000Z',
        resolvedAt: null,
      },
    ];
    renderApp(`/servers/${server.id}?ownershipTransfers=open`);

    const dialog = await screen.findByRole('dialog', { name: 'Transferencias del servidor' });
    expect(await within(dialog).findByRole('button', { name: 'Aceptar' })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId('location-search').textContent).toBe(''));
    expect(screen.getByTestId('location').textContent).toBe(`/servers/${server.id}`);
    // La corona muestra el punto por la solicitud recibida.
    expect(
      await screen.findByRole('button', {
        name: 'Transferencias pendientes, tiene solicitudes pendientes',
      }),
    ).toBeInTheDocument();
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

    const recipientRow = (await screen.findByText(profileNameOf(recipientId))).closest('li')!;
    fireEvent.contextMenu(recipientRow, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole('menuitem', { name: 'Transferir propiedad' }));
    const requestDialog = screen.getByRole('dialog', {
      name: `Transferir ownership a ${profileNameOf(recipientId)}`,
    });
    expect(requestDialog).toHaveTextContent('La propiedad cambia recién cuando la acepte');
    await user.click(within(requestDialog).getByRole('button', { name: 'Enviar solicitud' }));

    // La solicitud se sigue desde la pestaña Ownership de la administración.
    const admin = await screen.findByRole('dialog', { name: 'Administrar servidor' });
    expect(within(admin).getByRole('tab', { name: 'Ownership' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const requestCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([input, init]) =>
          input.toString().endsWith(`/servers/${server.id}/ownership-transfers`) &&
          init?.method === 'POST',
      );
    expect(JSON.parse(requestCall?.[1]?.body as string)).toEqual({ recipientId });

    await user.click(within(admin).getByRole('button', { name: 'Cerrar administración' }));
    await user.click(screen.getByRole('button', { name: /ajustes del servidor/i }));
    expect(
      within(await screen.findByRole('dialog', { name: 'Administrar servidor' })).getByRole(
        'button',
        { name: /eliminar servidor/i },
      ),
    ).toBeVisible();
  });

  it.each(['owner', 'administrator'])(
    'kicks from the member context menu as %s and refreshes the list',
    async (actor) => {
      const user = userEvent.setup();
      auth.user.id = actor === 'owner' ? server.ownerId : 'administrator';
      canManagePermissions = actor === 'administrator';
      listedMembers = [
        {
          membershipId: 'membership-owner',
          userId: server.ownerId,
          joinedAt: '2026-09-25T00:00:00.000Z',
        },
        {
          membershipId: 'membership-kicked',
          userId: 'kicked-user',
          joinedAt: '2026-09-25T00:00:01.000Z',
        },
      ];
      renderApp();
      const row = (await screen.findByText(profileNameOf('kicked-user'))).closest('li')!;
      fireEvent.contextMenu(row);
      await user.click(await screen.findByRole('menuitem', { name: 'Expulsar del servidor' }));
      const dialog = screen.getByRole('dialog', {
        name: `Expulsar a ${profileNameOf('kicked-user')}`,
      });
      await user.click(within(dialog).getByRole('button', { name: 'Expulsar del servidor' }));
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: `Expulsar a ${profileNameOf('kicked-user')}` }),
        ).not.toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(screen.queryByText(profileNameOf('kicked-user'))).not.toBeInTheDocument(),
      );
      expect(
        vi
          .mocked(global.fetch)
          .mock.calls.filter(
            ([url, init]) =>
              init?.method === 'DELETE' && url.toString().endsWith(`/members/membership-kicked`),
          ),
      ).toHaveLength(1);
    },
  );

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

    const bannedRow = (await screen.findByText(profileNameOf(bannedId))).closest('li')!;
    fireEvent.contextMenu(bannedRow, { clientX: 100, clientY: 100 });
    await user.click(screen.getByRole('menuitem', { name: 'Banear miembro' }));
    const banDialog = screen.getByRole('dialog', { name: `Banear a ${profileNameOf(bannedId)}` });
    await user.type(within(banDialog).getByLabelText('Motivo (opcional)'), '  spam  ');
    await user.click(within(banDialog).getByRole('button', { name: 'Banear' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /^Banear a/ })).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.queryByText(profileNameOf(bannedId))).not.toBeInTheDocument(),
    );
    const banCall = vi
      .mocked(global.fetch)
      .mock.calls.find(
        ([input, init]) =>
          input.toString().endsWith(`/servers/${server.id}/bans`) && init?.method === 'POST',
      );
    expect(JSON.parse(banCall?.[1]?.body as string)).toEqual({ userId: bannedId, reason: 'spam' });
  });

  it('lets a member with an ADMINISTRATOR role ban and open the bans list', async () => {
    const user = userEvent.setup();
    canManagePermissions = true;
    auth.user.id = 'admin-id';
    listedMembers = [
      {
        membershipId: 'membership-owner',
        userId: 'owner-id',
        joinedAt: '2026-09-25T00:00:00.000Z',
      },
      {
        membershipId: 'membership-admin',
        userId: 'admin-id',
        joinedAt: '2026-09-25T00:00:01.000Z',
      },
      {
        membershipId: 'membership-other',
        userId: 'other-member-id',
        joinedAt: '2026-09-25T00:00:02.000Z',
      },
    ];
    renderApp();

    // Al owner no lo puede vetar nadie: eso lo cubre MembersSidebar.test.
    const otherRow = (await screen.findByText(profileNameOf('other-member-id'))).closest('li')!;
    await waitFor(() =>
      expect(
        vi
          .mocked(global.fetch)
          .mock.calls.some(([input]) =>
            input.toString().endsWith(`/servers/${server.id}/permissions`),
          ),
      ).toBe(true),
    );
    fireEvent.contextMenu(otherRow, { clientX: 10, clientY: 10 });
    expect(await screen.findByRole('menuitem', { name: 'Banear miembro' })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });

    await user.click(screen.getByRole('button', { name: /ajustes del servidor/i }));
    expect(await screen.findByRole('tab', { name: 'Baneados' })).toBeVisible();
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

    fireEvent.contextMenu(
      (await screen.findByText(profileNameOf('other-member-id'))).closest('li')!,
    );
    expect(screen.queryByRole('menuitem', { name: 'Banear miembro' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Expulsar del servidor' }),
    ).not.toBeInTheDocument();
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
    await user.click(await screen.findByRole('tab', { name: 'Baneados' }));
    await user.click(
      await screen.findByRole('button', { name: `Desbanear a ${profileNameOf(bannedId)}` }),
    );
    const confirmation = screen.getByRole('dialog', {
      name: `Desbanear a ${profileNameOf(bannedId)}`,
    });
    await user.click(within(confirmation).getByRole('button', { name: 'Desbanear' }));

    expect(await screen.findByText('No hay usuarios baneados')).toBeVisible();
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
    await screen.findByRole('dialog', { name: 'Administrar servidor' });
    expect(screen.queryByRole('tab', { name: 'Baneados' })).not.toBeInTheDocument();
  });

  describe('server settings (SCRUM-53): name, icon and banner everywhere', () => {
    const renamed = (minute: number, name = 'Renamed server'): ServerUpdatedEvent => ({
      serverId: server.id,
      name,
      iconUrl: 'https://media.test/discordia-media/server_icon/new.png',
      bannerUrl: 'https://media.test/discordia-media/server_banner/new.webp',
      updatedAt: new Date(Date.UTC(2026, 9, 29, 15, minute)).toISOString(),
    });
    const railLink = (name: string) => screen.getByRole('link', { name });
    // La cabecera del sidebar: el botón del menú del servidor y, si hay, el banner.
    const header = (name: string) =>
      screen.getByRole('button', { name: `Opciones de ${name}` }).parentElement!;

    it('server.updated from another member updates the rail and the channel bar header live', async () => {
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      expect(header(server.name)).not.toHaveAttribute('data-banner');
      await waitFor(() => expect(auth.serverUpdated).not.toBeNull());

      act(() => auth.serverUpdated!(renamed(10)));

      expect(railLink('Renamed server').querySelector('img')).toHaveAttribute(
        'src',
        'https://media.test/discordia-media/server_icon/new.png',
      );
      const bannerHeader = header('Renamed server');
      expect(bannerHeader).toHaveAttribute('data-banner');
      expect(bannerHeader.querySelector('img')).toHaveAttribute(
        'src',
        'https://media.test/discordia-media/server_banner/new.webp',
      );
      expect(within(bannerHeader).getByText('Renamed server')).toBeVisible();

      // Uno más viejo (desorden) no vuelve atrás.
      act(() => auth.serverUpdated!(renamed(5, 'Old name')));
      expect(screen.queryByRole('link', { name: 'Old name' })).not.toBeInTheDocument();
      expect(railLink('Renamed server')).toBeVisible();

      // Sin banner la cabecera vuelve a ser la de siempre.
      act(() => auth.serverUpdated!({ ...renamed(11), bannerUrl: null }));
      expect(header('Renamed server')).not.toHaveAttribute('data-banner');
      expect(header('Renamed server').querySelector('img')).toBeNull();
    });

    it('the editor sees the saved name and banner right away, without waiting for the socket', async () => {
      const user = userEvent.setup();
      canManagePermissions = true;
      const baseFetch = global.fetch;
      const patches: unknown[] = [];
      global.fetch = vi.fn(async (input, init) => {
        if (input.toString().endsWith(`/servers/${server.id}`) && init?.method === 'PATCH') {
          patches.push(JSON.parse(init.body as string));
          return jsonResponse({
            ...server,
            name: 'Saved name',
            bannerUrl: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-10-29T15:00:00.000Z',
          });
        }
        return baseFetch(input, init);
      }) as typeof fetch;
      renderApp();
      await user.click(await screen.findByRole('button', { name: /Ajustes del servidor/ }));
      const nameInput = await screen.findByRole('textbox', { name: 'Nombre del servidor' });
      await user.clear(nameInput);
      await user.type(nameInput, 'Saved name');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await screen.findByRole('link', { name: 'Saved name' })).toBeVisible();
      expect(header('Saved name')).toBeVisible();
      expect(patches).toEqual([{ name: 'Saved name' }]);
      // El eco del socket con el mismo updatedAt no cambia nada.
      act(() =>
        auth.serverUpdated!({
          serverId: server.id,
          name: 'Saved name',
          iconUrl: null,
          bannerUrl: null,
          updatedAt: '2026-10-29T15:00:00.000Z',
        }),
      );
      expect(railLink('Saved name')).toBeVisible();
    });

    it('a member without canManage does not get the server information section', async () => {
      const user = userEvent.setup();
      renderApp();
      await user.click(await screen.findByRole('button', { name: /Ajustes del servidor/ }));
      await screen.findByRole('checkbox', { name: /mencionen roles/i });
      expect(screen.queryByRole('heading', { name: 'Información del servidor' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Nombre del servidor' })).toBeNull();
    });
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

    it('removes the open server and channel when the user is kicked, without treating it as a ban', async () => {
      renderApp(`/servers/${server.id}/channels/${channel.id}`);
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      emitRevoked(server.id, 'KICKED');
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
      expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
      expect(
        screen.getByText(`Fuiste expulsado de ${server.name}. Podés volver con una invitación.`),
      ).toBeVisible();
      expect(screen.queryByText(/Fuiste vetado/)).not.toBeInTheDocument();
    });

    it('removes the open server, leaves it and shows a notice when the user is banned', async () => {
      const user = userEvent.setup();
      renderApp();
      expect(await screen.findByRole('link', { name: server.name })).toBeVisible();
      expect(screen.getByTestId('location')).toHaveTextContent(`/servers/${server.id}`);

      emitRevoked(server.id, 'BANNED');

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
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

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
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

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
      expect(
        screen.getByText(`${server.name} está suspendido por el staff de Discordia.`),
      ).toBeVisible();
      // Sigue siendo miembro: aparece, marcado, pero sin enlace.
      expect(screen.queryByRole('link', { name: server.name })).not.toBeInTheDocument();
      expect(
        screen.getByText(`${server.name} (suspendido)`).closest('[data-suspended]'),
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

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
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

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/messages'));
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
      expect(await screen.findByText(profileNameOf(removedId))).toBeVisible();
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
        expect(screen.queryByText(profileNameOf(removedId))).not.toBeInTheDocument(),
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
      expect(await screen.findByText(profileNameOf('owner-id'))).toBeVisible();
      expect(screen.queryByText(profileNameOf(joinedId))).not.toBeInTheDocument();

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

      expect(await screen.findByText(profileNameOf(joinedId))).toBeVisible();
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
    const settings = await screen.findByRole('dialog', { name: 'Administrar servidor' });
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

  describe('barra de servidores ocultable (iPhone)', () => {
    const IPHONE_UA =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

    /** Pantalla de celular: ninguna media query de escritorio coincide. */
    const narrowScreen = () =>
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: false,
            media: query,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          }) as unknown as MediaQueryList,
      );

    beforeEach(() => {
      window.localStorage.removeItem('discordia.ui.railHidden');
      // jsdom no trae matchMedia: se define para poder espiarlo.
      if (typeof window.matchMedia !== 'function') {
        Object.defineProperty(window, 'matchMedia', {
          configurable: true,
          writable: true,
          value: (query: string) => ({
            matches: true,
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }),
        });
      }
    });
    afterEach(() => {
      vi.restoreAllMocks();
      Reflect.deleteProperty(window, 'matchMedia');
      window.localStorage.removeItem('discordia.ui.railHidden');
    });

    it('en la PC no ofrece ocultarla', async () => {
      renderApp();
      await screen.findByRole('link', { name: 'general' });
      expect(screen.queryByRole('button', { name: 'Ocultar servidores' })).not.toBeInTheDocument();
    });

    it('se oculta, vuelve con el panel de canales y se recuerda', async () => {
      const user = userEvent.setup();
      vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
      narrowScreen();
      const { unmount } = renderApp();
      await screen.findByRole('link', { name: 'general' });
      expect(screen.getByRole('complementary', { name: 'Servidores' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Ocultar servidores' }));
      expect(screen.queryByRole('complementary', { name: 'Servidores' })).not.toBeInTheDocument();
      expect(window.localStorage.getItem('discordia.ui.railHidden')).toBe('true');

      // Abrir los canales trae la barra para poder cambiar de servidor.
      await user.click(screen.getByRole('button', { name: /ver canales/ }));
      expect(screen.getByRole('complementary', { name: 'Servidores' })).toBeInTheDocument();

      // Al volver a abrir la app sigue oculta.
      unmount();
      renderApp();
      await screen.findByRole('button', { name: 'Mostrar servidores' });
      expect(screen.queryByRole('complementary', { name: 'Servidores' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Mostrar servidores' }));
      expect(screen.getByRole('complementary', { name: 'Servidores' })).toBeInTheDocument();
      expect(window.localStorage.getItem('discordia.ui.railHidden')).toBeNull();
    });
  });
});
