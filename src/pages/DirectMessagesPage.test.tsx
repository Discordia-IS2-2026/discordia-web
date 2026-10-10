import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthContext,
  clearUserProfilesCache,
  configureDiscordia,
  createMemoryStorage,
  removeStoredSession,
  storeSession,
} from '@discordia/core';
import type { AuthContextValue, DirectConversation, DirectMessage } from '@discordia/core';
import { DirectMessagesPage } from './DirectMessagesPage';
import { DirectMessagesRealtimeProvider } from '../realtime/DirectMessagesRealtimeProvider';

interface TestSocket {
  handlers: Map<string, (...args: unknown[]) => void>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}
const socketMocks = vi.hoisted(() => {
  vi.resetModules();
  return { clients: [] as TestSocket[], io: vi.fn() };
});
vi.mock('socket.io-client', () => ({ io: socketMocks.io }));
const socketEvent = (name: string, payload?: unknown) => {
  act(() => socketMocks.clients.at(-1)?.handlers.get(name)?.(payload));
};

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CHAT = 'dddddddd-dddd-5ddd-8ddd-dddddddddddd';
const OTHER_CHAT = 'eeeeeeee-eeee-5eee-8eee-eeeeeeeeeeee';
const initial: DirectMessage = {
  conversationId: CHAT,
  messageId: '581d3c50-bccb-11f1-8de9-0242ac120002',
  authorId: A,
  content: 'Primer mensaje privado',
  edited: false,
  deleted: false,
  createdAt: '2026-10-08T15:00:00.000Z',
  reactionsCount: 0,
};
const conversation: DirectConversation = {
  conversationId: CHAT,
  participantIds: [A, B],
  createdAt: initial.createdAt,
};
const auth: AuthContextValue = {
  user: {
    id: A,
    name: 'Ana',
    email: 'ana@test.local',
    role: 'user',
    created_at: initial.createdAt,
  },
  accessToken: 'test-access',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
let inbox: DirectConversation[];
let messages: DirectMessage[];
let requests: {
  path: string;
  method: string;
  body: Record<string, unknown> | null;
  authorization: string | null;
}[];
let failSend: boolean;
let historyError: boolean;
let inboxError: boolean;
let forbidden: boolean;
let historyMore: boolean;
let inboxMore: boolean;
let reactions: { emoji: string; userIds: string[]; count: number }[];
let deferredHistory: Promise<Response> | null;

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}
function Shell() {
  return (
    <>
      <LocationProbe />
      <Outlet />
    </>
  );
}
function open(path = `/messages/${CHAT}`) {
  return render(
    <AuthContext.Provider value={auth}>
      <DirectMessagesRealtimeProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<Shell />}>
              <Route path="messages" element={<DirectMessagesPage />} />
              <Route path="messages/new/:recipientId" element={<DirectMessagesPage />} />
              <Route path="messages/:conversationId" element={<DirectMessagesPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DirectMessagesRealtimeProvider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'http://localhost:3000',
    messagingUrl: 'http://localhost:4030',
    storage: createMemoryStorage(),
  });
  deferredHistory = null;
  socketMocks.clients.length = 0;
  socketMocks.io.mockReset();
  socketMocks.io.mockImplementation(() => {
    const handlers = new Map<string, (...args: unknown[]) => void>();
    const client = {
      handlers,
      connect: vi.fn(),
      disconnect: vi.fn(),
      on: vi.fn((name: string, listener: (...args: unknown[]) => void) =>
        handlers.set(name, listener),
      ),
      removeAllListeners: vi.fn(() => handlers.clear()),
      io: { opts: { query: {} }, on: vi.fn(), off: vi.fn() },
    };
    socketMocks.clients.push(client);
    return client;
  });
  clearUserProfilesCache();
  storeSession({
    user: auth.user!,
    access_token: 'test-access',
    refresh_token: 'test-refresh',
    expires_in: 3600,
  });
  inbox = [{ ...conversation }];
  messages = [{ ...initial }];
  requests = [];
  failSend = false;
  historyError = false;
  inboxError = false;
  forbidden = false;
  historyMore = false;
  inboxMore = false;
  reactions = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, options: RequestInit = {}) => {
      const url = new URL(String(input));
      const path = url.pathname;
      const method = options.method ?? 'GET';
      const body = options.body
        ? (JSON.parse(String(options.body)) as Record<string, unknown>)
        : null;
      requests.push({
        path,
        method,
        body,
        authorization: new Headers(options.headers).get('Authorization'),
      });
      if (path === '/users/me') return json({ ...auth.user, avatar_url: null, bio: '' });
      if (path === '/users')
        return json([
          { id: A, name: 'Ana', avatar_url: null },
          { id: B, name: 'Juan', avatar_url: null },
          { id: C, name: 'María', avatar_url: null },
        ]);
      if (path === '/direct-conversations') {
        if (inboxError)
          return json(
            {
              error: {
                message: 'No se pudieron cargar las conversaciones',
                code: 'internal_error',
              },
            },
            500,
          );
        if (url.searchParams.get('cursor') === 'page-2')
          return json({ items: [conversation], nextCursor: null });
        return json({ items: inbox, nextCursor: inboxMore ? 'page-2' : null });
      }
      if (path === `/direct-conversations/${CHAT}`)
        return forbidden
          ? json({ error: { code: 'forbidden', message: 'participant required' } }, 403)
          : json(conversation);
      if (path === `/direct-conversations/${OTHER_CHAT}`)
        return json({
          conversationId: OTHER_CHAT,
          participantIds: [A, C],
          createdAt: initial.createdAt,
        });
      if (path === '/direct-messages' && method === 'POST') {
        if (failSend) {
          failSend = false;
          return json(
            { error: { message: 'No se pudo enviar el mensaje', code: 'internal_error' } },
            500,
          );
        }
        const message: DirectMessage = {
          ...initial,
          messageId: '591d3c50-bccb-11f1-8de9-0242ac120002',
          content: String(body!.content),
          clientMsgId: String(body!.clientMsgId),
          createdAt: '2026-10-08T15:01:00.000Z',
        };
        inbox = [conversation];
        messages.push(message);
        return json(message, 201);
      }
      if (path.endsWith('/messages') && method === 'GET') {
        if (deferredHistory) {
          const result = deferredHistory;
          deferredHistory = null;
          return result;
        }
        if (historyError)
          return json(
            { error: { message: 'Historial no disponible', code: 'internal_error' } },
            500,
          );
        if (path.includes(OTHER_CHAT))
          return json({
            items: [
              { ...initial, conversationId: OTHER_CHAT, authorId: C, content: 'Mensaje de María' },
            ],
            nextCursor: null,
            prevCursor: null,
          });
        if (url.searchParams.get('cursor'))
          return json({
            items: [
              {
                ...initial,
                messageId: '571d3c50-bccb-11f1-8de9-0242ac120002',
                content: 'Mensaje anterior',
              },
            ],
            nextCursor: null,
            prevCursor: null,
          });
        return json({
          items: messages,
          nextCursor: historyMore ? initial.messageId : null,
          prevCursor: null,
        });
      }
      if (path.endsWith('/reactions') && method === 'GET')
        return json({ conversationId: CHAT, reactions });
      if (path.includes('/reactions/')) {
        const emoji = decodeURIComponent(path.split('/').at(-1)!);
        reactions = method === 'PUT' ? [{ emoji, count: 1, userIds: [A] }] : [];
        return new Response(null, { status: method === 'PUT' ? 201 : 204 });
      }
      if (path.includes('/messages/') && method === 'PATCH') {
        messages[0] = { ...messages[0]!, content: String(body!.content), edited: true };
        return json(messages[0]);
      }
      if (path.includes('/messages/') && method === 'DELETE') {
        messages[0] = { ...messages[0]!, content: '', deleted: true, reactionsCount: 0 };
        return new Response(null, { status: 204 });
      }
      throw new Error(`unexpected ${method} ${path}`);
    }),
  );
});
afterEach(() => {
  removeStoredSession();
  clearUserProfilesCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('first Web version of direct messages', () => {
  it('does not load private messages or show a composer if participation is rejected', async () => {
    forbidden = true;
    open();
    expect(await screen.findByText('No se pudo abrir el chat')).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(requests.some((request) => request.path.endsWith('/messages'))).toBe(false);
  });
  it('resumes a conversation found on a later inbox page', async () => {
    inbox = [];
    inboxMore = true;
    open(`/messages/new/${B}`);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/messages/${CHAT}`),
    );
    expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
  });
  it('loads older private messages using the returned cursor', async () => {
    historyMore = true;
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(screen.getByRole('button', { name: 'Cargar mensajes anteriores' }));
    expect(await screen.findByText('Mensaje anterior')).toBeVisible();
    expect(screen.getByText('Primer mensaje privado')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Cargar mensajes anteriores' }),
    ).not.toBeInTheDocument();
  });
  it('lists peers by name, loads history through Gateway and sends replies with one recipient POST', async () => {
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
    const textbox = await screen.findByRole('textbox', { name: 'Mensaje para Juan' });
    await user.type(textbox, 'Hola Juan{Enter}');
    expect(await screen.findByText('Hola Juan')).toBeVisible();
    const sent = requests.find((item) => item.method === 'POST');
    expect(sent).toMatchObject({
      path: '/direct-messages',
      authorization: 'Bearer test-access',
      body: { recipientId: B, content: 'Hola Juan' },
    });
    expect(sent!.body!.clientMsgId).toEqual(expect.any(String));
    expect(requests.some((item) => item.path.startsWith('/channels/'))).toBe(false);
  });
  it('creates the first conversation only after sending, then opens its confirmed history', async () => {
    inbox = [];
    messages = [];
    const user = userEvent.setup();
    open(`/messages/new/${B}`);
    const textbox = await screen.findByRole('textbox', { name: 'Mensaje para Juan' });
    expect(requests.filter((item) => item.method === 'POST')).toHaveLength(0);
    await user.type(textbox, 'Primera conversación{Enter}');
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/messages/${CHAT}`),
    );
    expect(await screen.findByText('Primera conversación')).toBeVisible();
  });
  it('opening a member resumes an existing conversation rather than showing an empty draft', async () => {
    open(`/messages/new/${B}`);
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`/messages/${CHAT}`),
    );
    expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
    expect(requests.filter((item) => item.method === 'POST')).toHaveLength(0);
  });
  it('keeps failed sends visible and retries with the same clientMsgId', async () => {
    failSend = true;
    const user = userEvent.setup();
    open();
    const textbox = await screen.findByRole('textbox', { name: 'Mensaje para Juan' });
    await user.type(textbox, 'Reintentar esto{Enter}');
    expect(await screen.findByText('No enviado')).toBeVisible();
    expect(screen.getByText('No se pudo enviar el mensaje')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByText('No enviado')).not.toBeInTheDocument());
    const posts = requests.filter((item) => item.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0]!.body).toEqual(posts[1]!.body);
  });
  it('edits and soft-deletes own messages through private endpoints', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const edit = screen.getByRole('textbox', { name: 'Editar mensaje' });
    await user.clear(edit);
    await user.type(edit, 'Texto corregido');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Texto corregido')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Acciones del mensaje' }));
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }));
    expect(await screen.findByText('Este mensaje fue eliminado.')).toBeVisible();
    expect(
      requests
        .filter((item) => item.method === 'PATCH' || item.method === 'DELETE')
        .map((item) => item.path),
    ).toEqual([
      `/direct-conversations/${CHAT}/messages/${initial.messageId}`,
      `/direct-conversations/${CHAT}/messages/${initial.messageId}`,
    ]);
  });
  it('shows incoming edits live without refresh buttons', async () => {
    open();
    await screen.findByText('Primer mensaje privado');
    socketEvent('dm.updated', {
      eventId: 'edit-1',
      type: 'dm.updated',
      conversation,
      message: { ...initial, content: 'Editado desde la otra sesión', edited: true },
    });
    expect(await screen.findByText('Editado desde la otra sesión')).toBeVisible();
    expect(screen.queryByText('Primer mensaje privado')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Actualizar/ })).not.toBeInTheDocument();
  });
  it('adds a first incoming conversation to the inbox without a refresh', async () => {
    inbox = [];
    open('/messages');
    await screen.findByText(/Todavía no tenés conversaciones/);
    socketEvent('dm.created', {
      eventId: 'incoming-1',
      type: 'dm.created',
      conversation,
      message: { ...initial, authorId: B, content: 'Hola desde Juan' },
    });
    expect(await screen.findByRole('link', { name: 'Juan' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Actualizar conversaciones' }),
    ).not.toBeInTheDocument();
  });
  it('delivers new messages, deletes and reactions live to the open private chat', async () => {
    open();
    await screen.findByText('Primer mensaje privado');
    const incoming = {
      ...initial,
      messageId: '591d3c50-bccb-11f1-8de9-0242ac120002',
      authorId: B,
      content: 'En vivo',
      createdAt: '2026-10-08T15:01:00Z',
    };
    socketEvent('dm.created', {
      eventId: 'created-1',
      type: 'dm.created',
      conversation,
      message: incoming,
    });
    expect(await screen.findByText('En vivo')).toBeVisible();
    socketEvent('dm.reaction.added', {
      eventId: 'reaction-1',
      type: 'dm.reaction.added',
      conversation,
      messageId: incoming.messageId,
      userId: B,
      emoji: '👍',
      reactions: [{ emoji: '👍', count: 1, userIds: [B] }],
    });
    expect(await screen.findByTitle('Reaccionar')).toHaveTextContent('👍');
    socketEvent('dm.deleted', {
      eventId: 'deleted-1',
      type: 'dm.deleted',
      conversation,
      message: { ...incoming, content: '', deleted: true, reactionsCount: 0 },
    });
    expect(await screen.findByText('Este mensaje fue eliminado.')).toBeVisible();
    expect(screen.queryByText('En vivo')).not.toBeInTheDocument();
  });
  it('reconciles messages and changes missed during a disconnection without periodic polling', async () => {
    open();
    await screen.findByText('Primer mensaje privado');
    socketEvent('connect');
    socketEvent('disconnect');
    messages[0] = { ...initial, content: 'Cambio mientras estaba desconectado', edited: true };
    socketEvent('connect');
    expect(await screen.findByText('Cambio mientras estaba desconectado')).toBeVisible();
    expect(screen.queryByText('Primer mensaje privado')).not.toBeInTheDocument();
  });
  it('keeps an edit received during the initial history load instead of replacing it with a stale snapshot', async () => {
    let release!: (response: Response) => void;
    deferredHistory = new Promise((resolve) => {
      release = resolve;
    });
    open();
    expect(await screen.findByRole('textbox', { name: 'Mensaje para Juan' })).toBeDisabled();
    socketEvent('dm.updated', {
      eventId: 'edit-during-load',
      type: 'dm.updated',
      conversation,
      message: { ...initial, content: 'Edición más reciente', edited: true },
    });
    await act(async () => {
      release(json({ items: [initial], nextCursor: null, prevCursor: null }));
    });
    expect(await screen.findByText('Edición más reciente')).toBeVisible();
    expect(screen.queryByText('Primer mensaje privado')).not.toBeInTheDocument();
  });
  it('ignores unrelated participants and keeps one authenticated inbox socket when changing conversations', async () => {
    const user = userEvent.setup();
    inbox.push({
      conversationId: OTHER_CHAT,
      participantIds: [A, C],
      createdAt: initial.createdAt,
    });
    open();
    await screen.findByText('Primer mensaje privado');
    socketEvent('dm.created', {
      eventId: 'foreign',
      type: 'dm.created',
      conversation: { ...conversation, participantIds: [B, C] },
      message: { ...initial, content: 'No debe llegar' },
    });
    expect(screen.queryByText('No debe llegar')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('link', { name: 'María' }));
    await screen.findByText('Mensaje de María');
    expect(socketMocks.clients).toHaveLength(1);
    expect(socketMocks.io).toHaveBeenCalledWith(
      '/direct',
      expect.objectContaining({ auth: { token: 'test-access' }, query: { token: 'test-access' } }),
    );
  });
  it('can recover a failed history request and keeps sending disabled until it succeeds', async () => {
    historyError = true;
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('Historial no disponible')).toBeVisible();
    expect(await screen.findByRole('textbox', { name: 'Mensaje para Juan' })).toBeDisabled();
    historyError = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
  });
  it('lists only existing conversations without people suggestions or member requests', async () => {
    open('/messages');
    expect(await screen.findByRole('link', { name: 'Juan' })).toBeVisible();
    const inbox = screen.getByRole('navigation', { name: 'Tus mensajes directos' });
    expect(within(inbox).getAllByRole('link')).toHaveLength(1);
    expect(
      screen.queryByRole('region', { name: 'Personas de tus servidores' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Enviar mensaje a|Nuevo mensaje/ }),
    ).not.toBeInTheDocument();
    expect(requests.some((request) => request.path.endsWith('/members'))).toBe(false);
  });
  it('explains the server context-menu entry when there are no conversations', async () => {
    inbox = [];
    open('/messages');
    expect(await screen.findByText(/Todavía no tenés conversaciones/)).toHaveTextContent(
      'Mandar MD',
    );
    expect(screen.getByRole('heading', { name: 'Tus conversaciones privadas' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Juan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(requests.some((request) => request.path.endsWith('/members'))).toBe(false);
  });
  it('switches conversations without retaining messages from the previous recipient', async () => {
    inbox.push({
      conversationId: OTHER_CHAT,
      participantIds: [A, C],
      createdAt: initial.createdAt,
    });
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(await screen.findByRole('link', { name: 'María' }));
    expect(await screen.findByText('Mensaje de María')).toBeVisible();
    expect(screen.queryByText('Primer mensaje privado')).not.toBeInTheDocument();
  });
  it('rejects self conversations before sending', async () => {
    open(`/messages/new/${A}`);
    expect(
      await screen.findByText('Elegí otro usuario para iniciar una conversación.'),
    ).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('surfaces inbox errors and allows a retry', async () => {
    inboxError = true;
    const user = userEvent.setup();
    open('/messages');
    expect(await screen.findByText('No se pudieron cargar tus conversaciones.')).toBeVisible();
    inboxError = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: 'Juan' })).toBeVisible();
  });
  it('adds and removes an own reaction using the direct conversation path', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(screen.getByRole('button', { name: 'Agregar reacción' }));
    await user.click(screen.getByRole('button', { name: 'Reaccionar con 👍' }));
    await waitFor(() => expect(requests.some((item) => item.method === 'PUT')).toBe(true));
    expect(requests.find((item) => item.method === 'PUT')!.path).toBe(
      `/direct-conversations/${CHAT}/messages/${initial.messageId}/reactions/${encodeURIComponent('👍')}`,
    );
    await user.click(await screen.findByTitle('Quitar mi reacción'));
    await waitFor(() => expect(requests.some((item) => item.method === 'DELETE')).toBe(true));
    expect(screen.queryByTitle('Quitar mi reacción')).not.toBeInTheDocument();
  });
});
