import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import type { Message, MessageReply } from '../types/message';
import { conversationReducer, initialConversationState } from './conversationReducer';
import { REPLY_TARGET_GONE_MESSAGE, useChannelConversation } from './useChannelConversation';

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

const reply: MessageReply = {
  messageId: 'original',
  authorId: 'otro',
  content: 'el original',
  mentions: [],
  deleted: false,
};

const sent = (overrides: Partial<Message> = {}): Message => ({
  messageId: 'nuevo',
  channelId: 'channel',
  authorId: 'actor',
  content: 'respuesta',
  mentions: ['otro'],
  edited: false,
  deleted: false,
  createdAt: '2026-11-21T00:00:00.000Z',
  reactionsCount: 0,
  replyTo: reply,
  ...overrides,
});

const setup = async () => {
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items: [],
    nextCursor: null,
    prevCursor: null,
  });
  const hook = renderHook(() => useChannelConversation('channel'), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
};

describe('responder mensajes', () => {
  it('manda replyToMessageId y mentionReplied (true por defecto)', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockResolvedValue(sent());
    const { result } = await setup();

    await act(() => result.current.send('respuesta', { replyTo: reply }));

    expect(send).toHaveBeenCalledWith('channel', {
      clientMsgId: expect.any(String),
      content: 'respuesta',
      replyToMessageId: 'original',
      mentionReplied: true,
    });
    expect(result.current.messages[0]?.replyTo).toEqual(reply);
  });

  it('respeta mentionReplied=false', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockResolvedValue(sent({ mentions: [] }));
    const { result } = await setup();

    await act(() => result.current.send('respuesta', { replyTo: reply, mentionReplied: false }));

    expect(send.mock.calls[0]?.[1]).toMatchObject({ mentionReplied: false });
  });

  it('un mensaje normal no manda campos de respuesta', async () => {
    const send = vi.spyOn(messagesApi, 'send').mockResolvedValue(sent({ replyTo: null }));
    const { result } = await setup();

    await act(() => result.current.send('hola'));

    expect(send.mock.calls[0]?.[1]).toEqual({ clientMsgId: expect.any(String), content: 'hola' });
  });

  it('el pendiente lleva la cita y el reintento la conserva', async () => {
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce(sent());
    const { result } = await setup();

    await act(() => result.current.send('respuesta', { replyTo: reply }));
    const failed = result.current.pending[0]!;
    expect(failed.replyTo).toEqual({ reply, mentionReplied: true });

    await act(() => result.current.retry(failed.clientMsgId));
    expect(send.mock.calls[1]?.[1]).toMatchObject({
      clientMsgId: failed.clientMsgId,
      replyToMessageId: 'original',
    });
  });

  it('si el original ya no está (invalid_reply_to) ofrece descartar en vez de reintentar', async () => {
    vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('bad', 400, { error: { code: 'invalid_reply_to', message: 'x' } }),
    );
    const { result } = await setup();

    await act(() => result.current.send('respuesta', { replyTo: reply }));

    expect(result.current.pending[0]).toMatchObject({
      status: 'failed',
      blocked: true,
      error: REPLY_TARGET_GONE_MESSAGE,
    });
  });
});

describe('conversationReducer con respuestas', () => {
  const base = { ...initialConversationState, status: 'ready' as const, messages: [sent()] };
  const event = {
    eventId: 'e',
    channelId: 'channel',
    bucket: 202611,
    messageId: 'nuevo',
    authorId: 'actor',
    content: 'editada',
    edited: true,
    deleted: false,
    createdAt: '2026-11-21T00:00:00.000Z',
  };

  it('message.updated (sin cita) conserva la cita que ya tenía', () => {
    const next = conversationReducer(base, {
      type: 'message/event',
      event: { ...event, type: 'message.updated' },
    });
    expect(next.messages[0]).toMatchObject({ content: 'editada', replyTo: reply });
  });

  it('message.deleted limpia la cita', () => {
    const next = conversationReducer(base, {
      type: 'message/event',
      event: { ...event, type: 'message.deleted', content: '', deleted: true },
    });
    expect(next.messages[0]?.replyTo).toBeNull();
  });

  it('message.created de otro trae la cita', () => {
    const next = conversationReducer(
      { ...initialConversationState, status: 'ready' },
      { type: 'message/event', event: { ...event, type: 'message.created', replyTo: reply } },
    );
    expect(next.messages[0]?.replyTo).toEqual(reply);
  });
});
