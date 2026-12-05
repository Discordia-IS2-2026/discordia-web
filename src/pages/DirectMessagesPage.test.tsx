import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthContext,
  UnreadContext,
  clearUserProfilesCache,
  configureDiscordia,
  createMemoryStorage,
  removeStoredSession,
  storeSession,
} from '@discordia/core';
import type {
  AuthContextValue,
  DirectConversation,
  DirectMessage,
  UnreadContextValue,
} from '@discordia/core';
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
// El chat directo usa la voz para el boton "Llamar"; aca no se monta el VoiceProvider.
const voiceMock = vi.hoisted(() => ({
  value: {
    activeCall: null as unknown,
    status: 'idle',
    startCall: vi.fn().mockResolvedValue(undefined),
    // Lo que lee el panel de la llamada (DMCallPanel) cuando hay una llamada en este chat.
    callParticipants: [] as unknown[],
    liveMuted: {},
    speaking: {},
    locallyMuted: {},
    error: null,
    callNotice: null,
    micError: null,
    cameraError: null,
    screenError: null,
    canShareScreen: false,
    isMuted: false,
    isCameraOn: false,
    isSharingScreen: false,
    isRoomOpen: false,
    leave: vi.fn().mockResolvedValue(undefined),
    toggleMute: vi.fn(),
    toggleCamera: vi.fn(),
    toggleScreenShare: vi.fn(),
    toggleLocalMute: vi.fn(),
    localVolumes: {},
    setLocalVolume: vi.fn(),
    openRoom: vi.fn(),
    dismissError: vi.fn(),
    dismissCallNotice: vi.fn(),
  },
}));
vi.mock('../voice/useVoice', () => ({ useVoice: () => voiceMock.value }));
// Avisos del chat: se espían para comprobar que el botón "Llamar" explica por qué no llama.
const toastMock = vi.hoisted(() => ({
  show: vi.fn(() => 0),
  dismiss: vi.fn(),
  dismissKey: vi.fn(),
}));
vi.mock('../state/ToastContext', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => toastMock,
}));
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
  mentions: [],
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

/** El composer se habilita cuando cargan el historial y el estado de bloqueo. */
async function enabledComposer() {
  const textbox = await screen.findByRole('textbox', { name: 'Mensaje para Juan' });
  await waitFor(() => expect(textbox).toBeEnabled());
  return textbox;
}

let inbox: DirectConversation[];
let messages: DirectMessage[];
let requests: {
  path: string;
  method: string;
  body: Record<string, unknown> | null;
  authorization: string | null;
}[];
let failSend: boolean;
let blockedSend: boolean;
let ownBlock: boolean;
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
function routes(path: string) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="messages" element={<DirectMessagesPage />} />
          <Route path="messages/new/:recipientId" element={<DirectMessagesPage />} />
          <Route path="messages/:conversationId" element={<DirectMessagesPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}
/** Sin `unread` usa el contexto por defecto (sin no leídos), como antes. */
function open(path = `/messages/${CHAT}`, unread?: UnreadContextValue) {
  return render(
    <AuthContext.Provider value={auth}>
      <DirectMessagesRealtimeProvider>
        {unread ? (
          <UnreadContext.Provider value={unread}>{routes(path)}</UnreadContext.Provider>
        ) : (
          routes(path)
        )}
      </DirectMessagesRealtimeProvider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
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
      off: vi.fn((name: string) => handlers.delete(name)),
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
  blockedSend = false;
  ownBlock = false;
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
      if (path.startsWith('/direct-messages/blocks/')) {
        if (method === 'GET')
          return json({ blocked: ownBlock, canSend: !ownBlock && !blockedSend });
        ownBlock = method === 'PUT';
        return new Response(null, { status: 204 });
      }
      if (path === '/direct-messages' && method === 'POST') {
        if (blockedSend || ownBlock)
          return json(
            {
              error: {
                code: 'direct_message_blocked',
                message: 'cannot send direct messages to this user',
              },
            },
            403,
          );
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
  voiceMock.value.activeCall = null;
  voiceMock.value.status = 'idle';
  removeStoredSession();
  clearUserProfilesCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('first Web version of direct messages', () => {
  it('Llamar inicia una llamada de voz con el otro usuario de la conversación (CA1)', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(await screen.findByRole('button', { name: 'Llamar' }));
    expect(voiceMock.value.startCall).toHaveBeenCalledWith(
      CHAT,
      expect.objectContaining({ id: B, name: 'Juan' }),
    );
  });

  it('Videollamada inicia la llamada con la cámara encendida', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(await screen.findByRole('button', { name: 'Videollamada' }));
    expect(voiceMock.value.startCall).toHaveBeenCalledWith(
      CHAT,
      expect.objectContaining({ id: B, name: 'Juan' }),
      { video: true },
    );
    expect(toastMock.show).not.toHaveBeenCalled();
  });

  it('en un chat nuevo Videollamada avisa que hay que escribir primero y no llama', async () => {
    inbox = [];
    messages = [];
    const user = userEvent.setup();
    open(`/messages/new/${B}`);
    await enabledComposer();
    await user.click(screen.getByRole('button', { name: 'Videollamada' }));
    expect(toastMock.show).toHaveBeenCalledWith('Enviá un mensaje para poder llamar.', {
      key: 'dm-call',
    });
    expect(voiceMock.value.startCall).not.toHaveBeenCalled();
  });

  it('en un chat nuevo (sin conversación) Llamar avisa que hay que escribir primero y no llama', async () => {
    inbox = [];
    messages = [];
    const user = userEvent.setup();
    open(`/messages/new/${B}`);
    await enabledComposer();
    const button = screen.getByRole('button', { name: 'Llamar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('title', 'Enviá un mensaje para poder llamar.');
    await user.click(button);
    expect(toastMock.show).toHaveBeenCalledWith('Enviá un mensaje para poder llamar.', {
      key: 'dm-call',
    });
    expect(voiceMock.value.startCall).not.toHaveBeenCalled();
  });

  it('con una llamada en curso, Llamar queda deshabilitado', async () => {
    voiceMock.value.activeCall = {
      id: 'call-1',
      conversationId: CHAT,
      peer: { id: B, name: 'Juan', avatarUrl: null },
      role: 'caller',
      phase: 'active',
    };
    voiceMock.value.status = 'connected';
    open();
    await screen.findByText('Primer mensaje privado');
    expect(await screen.findByRole('button', { name: 'Llamada en curso' })).toBeDisabled();
    // La llamada se ve dentro del chat con la otra persona, no solo en la barra de servidores.
    expect(screen.getByRole('region', { name: 'Llamada con la otra persona' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Colgar' })).toBeInTheDocument();
  });

  it('keeps logout and premium out of the side user panel', async () => {
    open();
    await screen.findByText('Primer mensaje privado');

    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Premium/ })).toBeNull();
  });

  it('shows the own-block notice and locks sending until confirmed unblocking', async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText('Primer mensaje privado');
    await user.click(await screen.findByRole('button', { name: 'Bloquear usuario' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('¿Querés bloquear a Juan?');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByRole('button', { name: 'Desbloquear usuario' })).toBeEnabled();
    expect(screen.getByText('Bloqueaste a este usuario')).toBeVisible();
    expect(screen.getByText('No pueden intercambiar mensajes directos.')).toBeVisible();
    expect(screen.getByText('Primer mensaje privado')).toBeVisible();
    const textbox = screen.getByRole('textbox', { name: 'Mensaje para Juan' });
    expect(textbox).toBeDisabled();
    expect(textbox).toHaveAttribute('placeholder', 'No podés enviar mensajes');
    await user.type(textbox, 'No debería salir{Enter}');
    expect(requests.some(({ method }) => method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Desbloquear usuario' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desbloquear' }),
    );
    expect(await screen.findByRole('button', { name: 'Bloquear usuario' })).toBeEnabled();
    expect(screen.queryByText('Bloqueaste a este usuario')).not.toBeInTheDocument();
    expect(
      requests
        .filter((request) => request.path.startsWith('/direct-messages/blocks/'))
        .map(({ method, authorization }) => ({ method, authorization })),
    ).toEqual([
      { method: 'GET', authorization: 'Bearer test-access' },
      { method: 'PUT', authorization: 'Bearer test-access' },
      { method: 'DELETE', authorization: 'Bearer test-access' },
      { method: 'GET', authorization: 'Bearer test-access' },
    ]);
    expect(textbox).toBeEnabled();
    await user.type(textbox, 'Ahora puedo escribir{Enter}');
    expect(await screen.findByText('Ahora puedo escribir')).toBeVisible();
  });

  it.each([false, true])(
    'shows an informational notice and restores the draft when a send discovers a block (own: %s)',
    async (blockedByMe) => {
      const user = userEvent.setup();
      open();
      const textbox = await enabledComposer();
      await waitFor(() => expect(textbox).toBeEnabled());
      blockedSend = !blockedByMe;
      ownBlock = blockedByMe;
      await user.type(textbox, 'No entregado{Enter}');
      const notice = await screen.findByText(
        blockedByMe ? 'Bloqueaste a este usuario' : 'No se puede enviar el mensaje',
      );
      expect(notice).toBeVisible();
      expect(notice.closest('[role="status"]')).not.toHaveAttribute('data-error');
      expect(screen.queryByText('No enviado')).not.toBeInTheDocument();
      expect(
        screen.queryByText('No podés enviar mensajes directos a este usuario.'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('cannot send direct messages to this user'),
      ).not.toBeInTheDocument();
      expect(messages).toHaveLength(1);
      expect(textbox).toBeDisabled();
      expect(textbox).toHaveValue('No entregado');
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('Primer mensaje privado')).toBeVisible();
    },
  );
  it('returns a retry rejected by a block to the draft without retaining an error row', async () => {
    failSend = true;
    const user = userEvent.setup();
    open();
    const textbox = await enabledComposer();
    await user.type(textbox, 'Guardar mi borrador{Enter}');
    await screen.findByText('No enviado');
    blockedSend = true;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('No se puede enviar el mensaje');
    expect(textbox).toHaveValue('Guardar mi borrador');
    expect(screen.queryByText('No enviado')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(messages).toHaveLength(1);
    const posts = requests.filter(({ method }) => method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0].body).toEqual(posts[1].body);
  });
  it('preserves newly typed text during a blocked send and waits for a deliberate send after unblocking', async () => {
    const normalFetch = fetch;
    let release!: () => void;
    const delayedSend = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, options: RequestInit = {}) => {
        if (new URL(String(input)).pathname === '/direct-messages' && options.method === 'POST')
          await delayedSend;
        return normalFetch(input, options);
      }),
    );
    const user = userEvent.setup();
    open();
    const textbox = await enabledComposer();
    await user.type(textbox, 'Texto inicial{Enter}');
    await user.type(textbox, 'Texto nuevo');
    blockedSend = true;
    await act(async () => release());
    await screen.findByText('No se puede enviar el mensaje');
    expect(textbox).toHaveValue('Texto inicial\nTexto nuevo');
    expect(screen.queryByText('No enviado')).not.toBeInTheDocument();
    blockedSend = false;
    socketEvent('connect');
    await waitFor(() => expect(textbox).toBeEnabled());
    expect(messages).toHaveLength(1);
    await user.type(textbox, '{Enter}');
    expect(await screen.findByText('Texto inicial Texto nuevo', { exact: false })).toBeVisible();
    expect(messages).toHaveLength(2);
  });
  it('shows recipient unavailability before sending and recovers after reconnection', async () => {
    blockedSend = true;
    open();
    expect(await screen.findByText('No se puede enviar el mensaje')).toBeVisible();
    expect(
      screen.getByText('Este usuario no está disponible para recibir tus mensajes directos.'),
    ).toBeVisible();
    const textbox = screen.getByRole('textbox', { name: 'Mensaje para Juan' });
    expect(textbox).toBeDisabled();
    expect(screen.getByText('Primer mensaje privado')).toBeVisible();
    expect(requests.some(({ method }) => method === 'POST')).toBe(false);
    blockedSend = false;
    socketEvent('connect');
    await waitFor(() => expect(textbox).toBeEnabled());
    expect(screen.queryByText('No se puede enviar el mensaje')).not.toBeInTheDocument();
  });
  it('keeps sending locked after removing only our side of a mutual block', async () => {
    ownBlock = true;
    blockedSend = true;
    const user = userEvent.setup();
    open();
    await screen.findByText('Bloqueaste a este usuario');
    await user.click(screen.getByRole('button', { name: 'Desbloquear usuario' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desbloquear' }),
    );
    expect(await screen.findByText('No se puede enviar el mensaje')).toBeVisible();
    expect(screen.queryByText('Bloqueaste a este usuario')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje para Juan' })).toBeDisabled();
    expect(requests.some(({ method }) => method === 'POST')).toBe(false);
  });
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
  it('separa por día los mensajes de días distintos, como Discord', async () => {
    messages = [
      { ...initial },
      {
        ...initial,
        messageId: '581d3c51-bccb-11f1-8de9-0242ac120002',
        content: 'Mismo día',
        createdAt: '2026-10-08T16:00:00.000Z',
      },
      {
        ...initial,
        messageId: '581d3c52-bccb-11f1-8de9-0242ac120002',
        content: 'Al otro día',
        createdAt: '2026-10-09T15:00:00.000Z',
      },
    ];
    open();
    await screen.findByText('Al otro día');
    const log = screen.getByRole('log');
    const dividers = within(log).getAllByRole('separator');
    expect(dividers.map((item) => item.textContent)).toEqual([
      '8 de octubre de 2026',
      '9 de octubre de 2026',
    ]);
    // El separador va justo antes del primer mensaje del día nuevo.
    expect(
      dividers[1]!.compareDocumentPosition(screen.getByText('Al otro día')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      dividers[1]!.compareDocumentPosition(screen.getByText('Mismo día')) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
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
    const textbox = await enabledComposer();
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
    const textbox = await enabledComposer();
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
    const textbox = await enabledComposer();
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
    const confirmation = screen.getByRole('dialog', { name: '¿Eliminar este mensaje?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Eliminar' }));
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
    // Mientras carga el historial ya se puede escribir (fix/escribir_mientras_carga).
    expect(await screen.findByRole('textbox', { name: 'Mensaje para Juan' })).toBeEnabled();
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
    // El buscador del prototipo solo filtra las conversaciones existentes.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await userEvent
      .setup()
      .type(screen.getByRole('searchbox', { name: 'Buscar conversación' }), 'zzz');
    expect(within(inbox).queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('Ninguna conversación coincide.')).toBeVisible();
    expect(requests.some((request) => request.path.endsWith('/members'))).toBe(false);
  });
  it('explains the server context-menu entry when there are no conversations', async () => {
    inbox = [];
    open('/messages');
    expect(await screen.findByText(/Todavía no tenés conversaciones/)).toHaveTextContent(
      'Mandar MD',
    );
    // Sin conversación abierta, en escritorio se ven los Amigos (US Amigos).
    expect(screen.getByRole('region', { name: 'Amigos' })).toBeVisible();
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

describe('unread direct messages', () => {
  const unread = (overrides: Partial<UnreadContextValue> = {}): UnreadContextValue => ({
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
  });

  it('shows the unread count of a conversation in the list, highlighted', async () => {
    open('/messages', unread({ directUnreadCount: (id) => (id === CHAT ? 2 : 0) }));

    const link = await screen.findByRole('link', { name: /Juan/ });
    expect(link).toHaveAttribute('data-unread');
    const badge = within(link).getByRole('img', { name: '2 mensajes sin leer' });
    expect(badge).toHaveTextContent('2');
    expect(badge).toHaveAttribute('data-mention-badge');
  });

  it('never shows the open conversation as unread', async () => {
    open(`/messages/${CHAT}`, unread({ directUnreadCount: () => 2 }));

    const link = await screen.findByRole('link', { name: /Juan/ });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).not.toHaveAttribute('data-unread');
    expect(within(link).queryByRole('img', { name: /sin leer/ })).toBeNull();
  });

  it('registers the open conversation and acks its last message after the debounce', async () => {
    const value = unread();
    const { unmount } = open(`/messages/${CHAT}`, value);

    expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
    expect(value.setActiveConversation).toHaveBeenCalledWith(CHAT);
    await waitFor(() => expect(value.markDirectRead).toHaveBeenCalledWith(CHAT, initial.messageId));

    unmount();
    expect(value.setActiveConversation).toHaveBeenLastCalledWith(null);
  });

  it('does not ack while the tab is hidden', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      const value = unread();
      open(`/messages/${CHAT}`, value);

      expect(await screen.findByText('Primer mensaje privado')).toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(value.markDirectRead).not.toHaveBeenCalled();
    } finally {
      visibility.mockRestore();
    }
  });
});
