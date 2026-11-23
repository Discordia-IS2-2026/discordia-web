import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { directMessagesApi } from '../api/directMessages';
import { messagesApi } from '../api/messages';
import type { Gif, Message, MessagePage } from '../types/message';
import type { DirectMessage } from '../types/direct';
import { useChannelConversation } from './useChannelConversation';
import { useDirectConversation } from './useDirectConversation';
import type { DirectMessagesRealtime } from './useDirectMessagesRealtime';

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

const gif: Gif = {
  id: 'abc123',
  title: 'Gato bailando',
  url: 'https://media2.giphy.com/media/abc123/giphy.mp4',
  previewUrl: 'https://media2.giphy.com/media/abc123/200.mp4',
  stillUrl: 'https://media2.giphy.com/media/abc123/giphy_s.gif',
  gifUrl: 'https://media2.giphy.com/media/abc123/200.gif',
  previewGifUrl: 'https://media2.giphy.com/media/abc123/100.gif',
  width: 480,
  height: 270,
  sizeBytes: 1234,
};

const sent = (clientMsgId: string): Message =>
  ({
    messageId: `m-${clientMsgId}`,
    channelId: 'channel',
    authorId: 'actor',
    content: '',
    attachments: [
      { kind: 'gif', url: gif.url, name: gif.title, contentType: 'video/mp4', sizeBytes: 1 },
    ],
    edited: false,
    deleted: false,
    createdAt: '2026-11-23T12:00:00.000Z',
    clientMsgId,
    reactions: [],
  }) as unknown as Message;

const emptyHistory = () =>
  vi
    .spyOn(messagesApi, 'getHistory')
    .mockResolvedValue({ items: [], nextCursor: null, prevCursor: null } as MessagePage);

const render = () =>
  renderHook(() => useChannelConversation('channel', { canSend: true }), { wrapper });

describe('enviar un GIF en un canal', () => {
  it('manda solo el id del GIF, sin texto ni archivos', async () => {
    emptyHistory();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockImplementation(async (_channel, body) => sent(body.clientMsgId));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { gif }));

    expect(send).toHaveBeenCalledTimes(1);
    const body = send.mock.calls[0]![1];
    expect(body).toMatchObject({ content: '', gif: { id: 'abc123' } });
    expect(body).not.toHaveProperty('attachments');
    expect(result.current.messages[0]?.attachments?.[0]?.kind).toBe('gif');
  });

  it('un GIF que ya no existe queda como no enviado y no se reintenta igual', async () => {
    emptyHistory();
    vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('x', 400, { error: { code: 'gif_not_found', message: 'x' } }),
    );
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { gif }));

    expect(result.current.pending[0]).toMatchObject({
      status: 'failed',
      error: 'Ese GIF ya no está disponible.',
      blocked: true,
      gif,
    });
  });

  it('el reintento después de un error de red manda el mismo GIF', async () => {
    emptyHistory();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockRejectedValueOnce(new Error('red caída'))
      .mockImplementation(async (_channel, body) => sent(body.clientMsgId));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { gif }));
    const failed = result.current.pending[0]!;
    expect(failed.status).toBe('failed');

    await act(() => result.current.retry(failed.clientMsgId));

    expect(send.mock.calls[1]![1]).toMatchObject({
      clientMsgId: failed.clientMsgId,
      gif: { id: 'abc123' },
    });
    expect(result.current.pending).toEqual([]);
  });

  it('enviado mientras carga el historial, queda en cola con el GIF y sale al terminar', async () => {
    let release!: (page: MessagePage) => void;
    vi.spyOn(messagesApi, 'getHistory').mockImplementation(
      () => new Promise((resolve) => (release = resolve as (page: MessagePage) => void)),
    );
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockImplementation(async (_channel, body) => sent(body.clientMsgId));
    const { result } = render();

    await act(() => result.current.send('', { gif }));
    expect(result.current.pending[0]).toMatchObject({ status: 'queued', gif });

    await act(async () =>
      release({ items: [], nextCursor: null, prevCursor: null } as MessagePage),
    );
    await waitFor(() => expect(result.current.pending).toEqual([]));
    expect(send.mock.calls[0]![1]).toMatchObject({ gif: { id: 'abc123' } });
  });

  it('el GIF descarta los archivos que vengan junto (messaging no acepta los dos)', async () => {
    emptyHistory();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockImplementation(async (_channel, body) => sent(body.clientMsgId));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() =>
      result.current.send('', {
        gif,
        attachments: [
          { id: 'f', name: 'a.png', contentType: 'image/png', sizeBytes: 1, body: null },
        ],
      }),
    );

    expect(send.mock.calls[0]![1]).not.toHaveProperty('attachments');
  });
});

const fakeRealtime = () =>
  ({ subscribe: () => () => {}, syncVersion: 0 }) as unknown as DirectMessagesRealtime;

describe('enviar un GIF en un MD', () => {
  it('manda el id del GIF al destinatario y queda en el chat', async () => {
    vi.spyOn(directMessagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    const send = vi.spyOn(directMessagesApi, 'send').mockImplementation(
      async (_recipient, body) =>
        ({
          conversationId: 'conv',
          messageId: 'dm-1',
          authorId: 'actor',
          content: '',
          attachments: [
            { kind: 'gif', url: gif.url, name: gif.title, contentType: 'video/mp4', sizeBytes: 1 },
          ],
          edited: false,
          deleted: false,
          createdAt: '2026-11-23T12:00:00.000Z',
          reactionsCount: 0,
          clientMsgId: body.clientMsgId,
        }) as DirectMessage,
    );
    const { result } = renderHook(
      () => useDirectConversation('otro', 'conv', vi.fn(), fakeRealtime()),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { gif }));

    expect(send).toHaveBeenCalledWith(
      'otro',
      expect.objectContaining({ content: '', gif: { id: 'abc123' } }),
    );
    expect(result.current.messages[0]?.attachments?.[0]?.kind).toBe('gif');
  });

  it('un GIF que ya no existe queda bloqueado con el mensaje en castellano', async () => {
    vi.spyOn(directMessagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    vi.spyOn(directMessagesApi, 'send').mockRejectedValue(
      new ApiError('x', 400, { error: { code: 'gif_not_found', message: 'x' } }),
    );
    const { result } = renderHook(
      () => useDirectConversation('otro', 'conv', vi.fn(), fakeRealtime()),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { gif }));

    expect(result.current.pending[0]).toMatchObject({
      status: 'failed',
      error: 'Ese GIF ya no está disponible.',
      blocked: true,
    });
  });
});
