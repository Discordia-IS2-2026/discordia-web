import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import { useChannelConversation } from './useChannelConversation';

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

describe('last-moment channel send checks', () => {
  it('loads the history window around a search result', async () => {
    const getHistory = vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [], nextCursor: null, prevCursor: null,
    });
    const { result } = renderHook(
      () => useChannelConversation('channel', { initialMessageId: 'target-message' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getHistory).toHaveBeenCalledWith('channel', { around: 'target-message' }, expect.any(AbortSignal));
  });
  it('blocks direct sends and retry callbacks when the latest snapshot forbids sending', async () => {
    vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    const send = vi.spyOn(messagesApi, 'send').mockRejectedValue(new Error('offline'));
    const { result, rerender } = renderHook(
      ({ canSend }) => useChannelConversation('channel', { canSend }),
      { wrapper, initialProps: { canSend: true } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.send('Primero');
    });
    const pending = result.current.pending[0];
    rerender({ canSend: false });
    await act(async () => {
      await result.current.send('No autorizado');
      await result.current.retry(pending.clientMsgId);
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.pending[0].content).toBe('Primero');
  });

  it('marks a send rejected for blocked words: tells why, cannot be retried, can be discarded', async () => {
    vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    const send = vi.spyOn(messagesApi, 'send').mockRejectedValue(
      new ApiError('message contains words blocked in this server', 422, {
        error: { code: 'blocked_words', message: 'x', words: ['troll'] },
      }),
    );
    const { result } = renderHook(() => useChannelConversation('channel'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.send('sos un troll');
    });
    const pending = result.current.pending[0];
    expect(pending).toMatchObject({
      status: 'failed',
      blocked: true,
      error: 'El mensaje tiene una palabra prohibida en este servidor: «troll».',
    });

    await act(async () => {
      await result.current.retry(pending.clientMsgId);
    });
    expect(send).toHaveBeenCalledTimes(1);

    act(() => result.current.discard(pending.clientMsgId));
    expect(result.current.pending).toEqual([]);
  });

  it('explains in Spanish an edit rejected for blocked words', async () => {
    vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    vi.spyOn(messagesApi, 'edit').mockRejectedValue(
      new ApiError('message contains words blocked in this server', 422, {
        error: { code: 'blocked_words', message: 'x', words: ['troll', 'spoiler'] },
      }),
    );
    const { result } = renderHook(() => useChannelConversation('channel'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await expect(result.current.edit('message-1', 'troll spoiler')).rejects.toThrow(
      'El mensaje tiene palabras prohibidas en este servidor: «troll», «spoiler».',
    );
  });

  it('does not let the same snapshot release a 403 latch; a newer verified grant may release it', async () => {
    vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
      items: [],
      nextCursor: null,
      prevCursor: null,
    });
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockRejectedValue(new ApiError('forbidden', 403, null));
    const onSendForbidden = vi.fn();
    const { result, rerender } = renderHook(
      ({ revision }) =>
        useChannelConversation('channel', {
          canSend: true,
          permissionsRevision: revision,
          onSendForbidden,
        }),
      { wrapper, initialProps: { revision: 1 } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.send('Borrador');
    });
    expect(onSendForbidden).toHaveBeenCalledWith('Borrador');
    expect(result.current.pending).toEqual([]);
    await act(async () => {
      await result.current.send('Bloqueado');
    });
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ revision: 2 });
    await act(async () => {
      await result.current.send('Revalidado');
    });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

it('rolls back rejected optimistic custom additions and removals without losing other reactors', async () => {
  const token = '<a:dance:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa>';
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({items: [], nextCursor: null});
  const add = vi.spyOn(messagesApi, 'addReaction');
  const remove = vi.spyOn(messagesApi, 'removeReaction');
  const { result } = renderHook(() => useChannelConversation('channel'), { wrapper });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  act(() => result.current.applyReactionEvent({eventId: 'other', type: 'reaction.added', channelId: 'channel', messageId: 'message', emoji: token, userId: 'other'}));
  let reject!: (error: unknown) => void;
  add.mockReturnValue(new Promise((_done, fail) => { reject = fail; }));
  let pending!: Promise<void>;
  act(() => { pending = result.current.toggleReaction('message', token); });
  expect(result.current.reactionDetails.message[token]).toEqual(['other', 'actor']);
  await act(async () => {
    reject(new ApiError('forbidden', 403, { code: 'premium_required' }));
    await expect(pending).rejects.toBeInstanceOf(ApiError);
  });
  expect(result.current.reactionDetails.message[token]).toEqual(['other']);
  act(() => result.current.applyReactionEvent({eventId: 'own', type: 'reaction.added', channelId: 'channel', messageId: 'message', emoji: token, userId: 'actor'}));
  remove.mockRejectedValue(new Error('offline'));
  await act(async () => { await expect(result.current.toggleReaction('message', token)).rejects.toThrow('offline'); });
  expect(result.current.reactionDetails.message[token]).toEqual(['other', 'actor']);
});
