import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { messagesApi } from '../api/messages';
import { AuthContext } from '../auth/AuthContext';
import type { AuthContextValue } from '../auth/AuthContext';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import type { GetHistoryParams, Message, MessageEvent, MessagePage } from '../types/message';
import { useChannelRealtime } from './useChannelRealtime';

// H-09: ediciones y borrados que pasan con el socket caído llegan al reconectar.

type Handler = (payload?: unknown) => void;
interface FakeSocket {
  handlers: Map<string, Handler[]>;
  connected: boolean;
  fire: (name: string, payload?: unknown) => void;
}

// setup.ts ya cargó core con el socket.io real: se descarta para que use este mock.
const sockets = vi.hoisted(() => {
  vi.resetModules();
  return { list: [] as FakeSocket[] };
});
vi.mock('socket.io-client', () => ({
  io: () => {
    const handlers = new Map<string, Handler[]>();
    const socket = {
      handlers,
      connected: false,
      on: (name: string, handler: Handler) => {
        handlers.set(name, [...(handlers.get(name) ?? []), handler]);
      },
      off: (name: string, handler: Handler) => {
        handlers.set(
          name,
          (handlers.get(name) ?? []).filter((item) => item !== handler),
        );
      },
      emit: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      fire: (name: string, payload?: unknown) => {
        for (const handler of handlers.get(name) ?? []) handler(payload);
      },
    };
    sockets.list.push(socket);
    return socket;
  },
}));

const CHANNEL = 'channel-1';
const auth = {
  user: { id: 'me', name: 'Yo', email: '', role: 'user', created_at: '' },
  accessToken: 'token',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
} as unknown as AuthContextValue;
const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
);

const message = (n: number, overrides: Partial<Message> = {}): Message =>
  ({
    messageId: `m-${String(n).padStart(4, '0')}`,
    channelId: CHANNEL,
    authorId: 'ana',
    content: `mensaje ${n}`,
    edited: false,
    deleted: false,
    createdAt: new Date(Date.UTC(2026, 11, 1, 10, 0, 0, n)).toISOString(),
    reactionsCount: 0,
    mentions: [],
    ...overrides,
  }) as Message;

/** El servidor de mensajes: la verdad, que cambia mientras el socket está caído. */
let server: Message[] = [];
/** Otro canal (un hilo), para cambiar de canal en medio de un resync. */
let threadServer: Message[] = [];
const historyCalls: GetHistoryParams[] = [];
/** Pedidos de resync (limit 100) que el test libera a mano; vacío = responden solos. */
let holdResync: Array<() => void> | null = null;

const page = (items: Message[], nextCursor: string | null): MessagePage =>
  ({ items, nextCursor, prevCursor: null }) as MessagePage;

const answer = (params: GetHistoryParams, channelId = CHANNEL): MessagePage => {
  const sorted = [...(channelId === CHANNEL ? server : threadServer)].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  if (params.around) return page(sorted, null);
  if (params.direction === 'after') {
    const index = sorted.findIndex((item) => item.messageId === params.cursor);
    return page(sorted.slice(index + 1, index + 1 + (params.limit ?? 50)), null);
  }
  const end = params.cursor
    ? sorted.findIndex((item) => item.messageId === params.cursor)
    : sorted.length;
  const limit = params.limit ?? 50;
  const start = Math.max(0, end - limit);
  return page(sorted.slice(start, end), start > 0 ? sorted[start]!.messageId : null);
};

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://example.test',
    messagingUrl: 'https://example.test',
    storage: createMemoryStorage(),
  });
  sockets.list.length = 0;
  historyCalls.length = 0;
  holdResync = null;
  server = [message(1), message(2), message(3)];
  threadServer = [];
  vi.spyOn(messagesApi, 'getHistory').mockImplementation(async (channelId, params = {}) => {
    historyCalls.push(params);
    const snapshot = answer(params, channelId);
    if (holdResync && params.limit === 100) {
      await new Promise<void>((release) => holdResync!.push(release));
    }
    return snapshot;
  });
});
afterEach(() => vi.restoreAllMocks());

const socket = () => sockets.list[sockets.list.length - 1]!;

/** Monta el canal, espera la carga inicial y conecta el socket. */
const open = async (channelId = CHANNEL) => {
  const hook = renderHook(({ id }) => useChannelRealtime(id), {
    wrapper,
    initialProps: { id: channelId },
  });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await waitFor(() => expect(sockets.list.length).toBeGreaterThan(0));
  act(() => socket().fire('connect'));
  await waitFor(() => expect(hook.result.current.isConnected).toBe(true));
  return hook;
};
const resyncRequests = () => historyCalls.filter((params) => params.limit === 100);
const byId = (messages: Message[], n: number) =>
  messages.find((item) => item.messageId === message(n).messageId);

/** Socket caído, el servidor cambia, el socket vuelve. */
const offline = async (hook: Awaited<ReturnType<typeof open>>, change: () => void) => {
  act(() => socket().fire('disconnect'));
  change();
  act(() => socket().fire('connect'));
  await waitFor(() => expect(resyncRequests().length).toBeGreaterThan(0));
  return hook;
};

describe('useChannelRealtime: resync after the socket was down (H-09)', () => {
  it('a message edited while offline shows the new text, marked as edited', async () => {
    const hook = await open();
    await offline(hook, () => {
      server = server.map((item) =>
        item.messageId === message(2).messageId
          ? { ...item, content: 'texto corregido', edited: true }
          : item,
      );
    });
    await waitFor(() =>
      expect(byId(hook.result.current.messages, 2)).toMatchObject({
        content: 'texto corregido',
        edited: true,
      }),
    );
  });

  it('a message deleted while offline shows as deleted, also by a moderator', async () => {
    const hook = await open();
    await offline(hook, () => {
      server = server.map((item) =>
        item.messageId === message(1).messageId
          ? { ...item, content: '', deleted: true, byModerator: true }
          : item.messageId === message(3).messageId
            ? { ...item, content: '', deleted: true }
            : item,
      );
    });
    await waitFor(() =>
      expect(byId(hook.result.current.messages, 1)).toMatchObject({
        deleted: true,
        byModerator: true,
        content: '',
      }),
    );
    expect(byId(hook.result.current.messages, 3)).toMatchObject({ deleted: true });
    expect(byId(hook.result.current.messages, 3)?.byModerator).toBeUndefined();
  });

  it('new messages arrive as before, without duplicates', async () => {
    const hook = await open();
    await offline(hook, () => {
      server = [...server, message(4), message(5)];
    });
    await waitFor(() => expect(hook.result.current.messages).toHaveLength(5));
    const ids = hook.result.current.messages.map((item) => item.messageId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('an own message pending to send is neither lost nor duplicated', async () => {
    let deliver!: (sent: Message) => void;
    vi.spyOn(messagesApi, 'send').mockReturnValue(
      new Promise((resolve) => {
        deliver = resolve;
      }),
    );
    const hook = await open();
    act(() => {
      void hook.result.current.send('hola desde el tren');
    });
    await waitFor(() => expect(hook.result.current.pending).toHaveLength(1));
    const clientMsgId = hook.result.current.pending[0]!.clientMsgId;

    // El servidor lo guardó, pero la respuesta y el evento se perdieron con la caída.
    const saved = message(4, {
      authorId: 'me',
      content: 'hola desde el tren',
      clientMsgId,
    } as Partial<Message>);
    await offline(hook, () => {
      server = [...server, saved];
    });
    await waitFor(() => expect(byId(hook.result.current.messages, 4)).toBeDefined());

    await act(async () => deliver(saved));
    expect(hook.result.current.pending).toHaveLength(0);
    expect(
      hook.result.current.messages.filter((item) => item.messageId === saved.messageId),
    ).toHaveLength(1);
  });

  it('without a disconnection there is no extra request', async () => {
    const hook = await open();
    await waitFor(() =>
      expect(historyCalls.some((params) => params.direction === 'after')).toBe(true),
    );
    // Un evento en vivo tampoco pide nada.
    act(() =>
      socket().fire('message.updated', {
        type: 'message.updated',
        ...message(2, { content: 'en vivo', edited: true }),
      } as unknown as MessageEvent),
    );
    await new Promise((done) => setTimeout(done, 20));
    expect(resyncRequests()).toHaveLength(0);
    // Carga inicial + el catchUp de siempre.
    expect(historyCalls).toHaveLength(2);
    expect(byId(hook.result.current.messages, 2)?.content).toBe('en vivo');
  });

  it('an event that arrives during the resync wins over the older response', async () => {
    const hook = await open();
    holdResync = [];
    act(() => socket().fire('disconnect'));
    server = server.map((item) =>
      item.messageId === message(2).messageId
        ? { ...item, content: 'versión vieja', edited: true }
        : item,
    );
    act(() => socket().fire('connect'));
    await waitFor(() => expect(holdResync).toHaveLength(1));

    // Mientras se espera la respuesta (ya vieja), llega una edición más nueva.
    act(() =>
      socket().fire('message.updated', {
        type: 'message.updated',
        ...message(2, { content: 'versión nueva', edited: true }),
      } as unknown as MessageEvent),
    );
    await act(async () => holdResync!.shift()!());
    await waitFor(() => expect(resyncRequests()).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 0));
    expect(byId(hook.result.current.messages, 2)?.content).toBe('versión nueva');
  });

  it('a resync of a channel the user left is discarded, even after coming back to it', async () => {
    const hook = await open();
    holdResync = [];
    act(() => socket().fire('disconnect'));
    // La respuesta del resync sale con esta versión y queda en vuelo.
    server = server.map((item) =>
      item.messageId === message(2).messageId
        ? { ...item, content: 'versión vieja', edited: true }
        : item,
    );
    act(() => socket().fire('connect'));
    await waitFor(() => expect(holdResync).toHaveLength(1));

    // Se va a un hilo y vuelve al canal: la carga nueva ya trae lo actual.
    threadServer = [message(10, { channelId: 'thread-1', content: 'en el hilo' })];
    hook.rerender({ id: 'thread-1' });
    await waitFor(() => expect(hook.result.current.messages).toEqual(threadServer));
    server = server.map((item) =>
      item.messageId === message(2).messageId ? { ...item, content: 'versión actual' } : item,
    );
    hook.rerender({ id: CHANNEL });
    await waitFor(() =>
      expect(byId(hook.result.current.messages, 2)?.content).toBe('versión actual'),
    );

    // La respuesta vieja llega tarde: no pisa al canal ni al hilo.
    await act(async () => holdResync!.shift()!());
    await new Promise((done) => setTimeout(done, 0));
    expect(byId(hook.result.current.messages, 2)?.content).toBe('versión actual');
  });

  it('a resync in flight when the screen unmounts is ignored', async () => {
    const hook = await open();
    holdResync = [];
    act(() => socket().fire('disconnect'));
    act(() => socket().fire('connect'));
    await waitFor(() => expect(holdResync).toHaveLength(1));
    const errors = vi.spyOn(console, 'error');
    hook.unmount();
    await act(async () => holdResync!.shift()!());
    await new Promise((done) => setTimeout(done, 0));
    expect(errors).not.toHaveBeenCalled();
  });

  it('asks for at most 3 pages of the loaded window', async () => {
    server = Array.from({ length: 450 }, (_, index) => message(index + 1));
    vi.mocked(messagesApi.getHistory).mockImplementation(async (_channel, params = {}) => {
      historyCalls.push(params);
      // La carga inicial trae todo (como si se hubiera scrolleado hacia atrás).
      if (historyCalls.length === 1) return page(server, null);
      return answer(params);
    });
    const hook = await open();
    await offline(hook, () => undefined);
    await waitFor(() => expect(resyncRequests()).toHaveLength(3));
    await new Promise((done) => setTimeout(done, 20));
    expect(resyncRequests()).toHaveLength(3);
  });
});
