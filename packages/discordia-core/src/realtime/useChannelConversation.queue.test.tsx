import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import type { Message, MessagePage } from '../types/message';
import { useChannelConversation } from './useChannelConversation';
import type { ChannelConversationOptions } from './useChannelConversation';

const auth = {
  user: { id: 'actor', name: 'Actor', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
);
afterEach(() => vi.restoreAllMocks());

let serverClock = 0;
/** Como el servidor: cada mensaje guardado tiene un instante posterior al anterior. */
const sent = (clientMsgId: string, content: string): Message =>
  ({
    messageId: `m-${String(serverClock).padStart(4, '0')}-${clientMsgId}`,
    channelId: 'channel',
    bucket: 202611,
    authorId: 'actor',
    content,
    edited: false,
    deleted: false,
    createdAt: new Date(Date.UTC(2026, 10, 21, 12, 0, serverClock++)).toISOString(),
    clientMsgId,
    reactions: [],
  }) as unknown as Message;

/** Historial que no responde hasta que el test lo libera. */
const deferredHistory = () => {
  let release!: (page: MessagePage) => void;
  let fail!: (error: unknown) => void;
  vi.spyOn(messagesApi, 'getHistory').mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        release = resolve as (page: MessagePage) => void;
        fail = reject;
      }),
  );
  return {
    release: () => release({ items: [], nextCursor: null, prevCursor: null } as MessagePage),
    fail: (error: unknown) => fail(error),
  };
};

const render = (options: ChannelConversationOptions) =>
  renderHook((props: ChannelConversationOptions) => useChannelConversation('channel', props), {
    wrapper,
    initialProps: options,
  });

describe('enviar mientras carga el historial', () => {
  it('encola sin pegarle a la API y lo envía solo al terminar, en orden', async () => {
    const history = deferredHistory();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockImplementation(async (_channel, body) => sent(body.clientMsgId, body.content));
    const { result } = render({ canSend: true });

    await act(() => result.current.send('primero'));
    await act(() => result.current.send('segundo'));
    expect(send).not.toHaveBeenCalled();
    expect(result.current.pending.map((item) => [item.content, item.status])).toEqual([
      ['primero', 'queued'],
      ['segundo', 'queued'],
    ]);
    const queuedIds = result.current.pending.map((item) => item.clientMsgId);

    await act(async () => history.release());
    await waitFor(() => expect(result.current.pending).toEqual([]));
    expect(send.mock.calls.map(([, body]) => body.content)).toEqual(['primero', 'segundo']);
    // Mismo clientMsgId que el encolado: un reintento no duplica el mensaje.
    expect(send.mock.calls.map(([, body]) => body.clientMsgId)).toEqual(queuedIds);
    expect(result.current.messages.map((message) => message.content)).toEqual([
      'primero',
      'segundo',
    ]);
  });

  it('si el historial falla, lo encolado queda como fallido (no se pierde)', async () => {
    const history = deferredHistory();
    const send = vi.spyOn(messagesApi, 'send');
    const { result } = render({ canSend: true });

    await act(() => result.current.send('hola'));
    await act(async () => history.fail(new Error('red caída')));

    await waitFor(() => expect(result.current.pending[0]?.status).toBe('failed'));
    expect(result.current.pending[0].content).toBe('hola');
    expect(send).not.toHaveBeenCalled();
  });

  it('si al terminar de cargar ya no puede enviar, no lo manda y queda como fallido', async () => {
    const history = deferredHistory();
    const send = vi.spyOn(messagesApi, 'send');
    const { result, rerender } = render({ canSend: true });

    await act(() => result.current.send('hola'));
    rerender({ canSend: false });
    await act(async () => history.release());

    await waitFor(() => expect(result.current.pending[0]?.status).toBe('failed'));
    expect(send).not.toHaveBeenCalled();
  });

  it('sin permiso de envío no encola nada', async () => {
    deferredHistory();
    const { result } = render({ canSend: false });
    await act(() => result.current.send('hola'));
    expect(result.current.pending).toEqual([]);
  });

  it('un 403 al enviar lo encolado sigue la política de siempre (restaura el borrador)', async () => {
    const history = deferredHistory();
    vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('forbidden', 403, { error: { code: 'forbidden', message: 'x' } }),
    );
    const onSendForbidden = vi.fn();
    const { result } = render({ canSend: true, onSendForbidden });

    await act(() => result.current.send('hola'));
    await act(async () => history.release());

    await waitFor(() => expect(onSendForbidden).toHaveBeenCalledWith('hola'));
    expect(result.current.pending).toEqual([]);
  });
});
