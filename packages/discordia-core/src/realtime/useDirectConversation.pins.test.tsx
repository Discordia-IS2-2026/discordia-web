import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { directMessagesApi } from '../api/directMessages';
import type { DirectEvent, DirectMessage } from '../types/direct';
import { useDirectConversation } from './useDirectConversation';
import type { DirectMessagesRealtime } from './useDirectMessagesRealtime';

const auth = {
  user: { id: 'yo', name: 'Yo', email: '', role: 'user' as const, created_at: '' },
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

const conversation = {
  conversationId: 'conv',
  participantIds: ['yo', 'otro'] as [string, string],
  createdAt: '2026-11-01T00:00:00.000Z',
};
const message: DirectMessage = {
  conversationId: 'conv',
  messageId: 'msg-1',
  authorId: 'otro',
  content: 'la dirección es Corrientes 1234',
  edited: false,
  deleted: false,
  createdAt: '2026-11-21T10:00:00.000Z',
  reactionsCount: 0,
  mentions: [],
};
const notice: DirectMessage = {
  ...message,
  messageId: 'notice-1',
  authorId: 'otro',
  content: '',
  createdAt: '2026-11-22T10:00:00.000Z',
  system: { type: 'pin', pinnedMessageId: 'msg-1' },
};

const fakeRealtime = () => {
  let listener: ((event: DirectEvent) => void) | null = null;
  const realtime = {
    subscribe: (next: (event: DirectEvent) => void) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
    syncVersion: 0,
  } as unknown as DirectMessagesRealtime;
  return { realtime, emit: (event: DirectEvent) => listener?.(event) };
};

describe('useDirectConversation con fijados', () => {
  it('fija, suma el aviso al chat y mantiene la lista con los eventos en vivo', async () => {
    vi.spyOn(directMessagesApi, 'getHistory').mockResolvedValue({
      items: [message],
      nextCursor: null,
      prevCursor: null,
    });
    vi.spyOn(directMessagesApi, 'listPins').mockResolvedValue({
      conversationId: 'conv',
      items: [],
    });
    vi.spyOn(directMessagesApi, 'pin').mockResolvedValue({
      conversationId: 'conv',
      messageId: 'msg-1',
      pinnedBy: 'yo',
      pinnedAt: '2026-11-22T10:00:00.000Z',
      message,
      systemMessage: { ...notice, authorId: 'yo' },
    });
    const unpin = vi.spyOn(directMessagesApi, 'unpin').mockResolvedValue(undefined);
    const { realtime, emit } = fakeRealtime();
    const { result } = renderHook(() => useDirectConversation('otro', 'conv', vi.fn(), realtime), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.loadPins!());
    await act(() => result.current.pin!('msg-1'));

    expect(result.current.messages.map((item) => [item.messageId, item.pinned ?? false])).toEqual([
      ['msg-1', true],
      ['notice-1', false],
    ]);
    expect(result.current.messages[1]?.system).toEqual(notice.system);
    expect(result.current.pins?.map((pin) => pin.messageId)).toEqual(['msg-1']);

    act(() =>
      emit({
        eventId: 'e1',
        type: 'dm.unpinned',
        conversation,
        messageId: 'msg-1',
        userId: 'otro',
      }),
    );
    expect(result.current.pins).toEqual([]);
    expect(result.current.messages[0]?.pinned).toBe(false);

    await act(() => result.current.unpin!('msg-1'));
    expect(unpin).toHaveBeenCalledWith('conv', 'msg-1');
  });

  it('un dm.pinned de la otra persona marca el mensaje y agrega su aviso', async () => {
    vi.spyOn(directMessagesApi, 'getHistory').mockResolvedValue({
      items: [message],
      nextCursor: null,
      prevCursor: null,
    });
    const { realtime, emit } = fakeRealtime();
    const { result } = renderHook(() => useDirectConversation('otro', 'conv', vi.fn(), realtime), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() =>
      emit({
        eventId: 'e2',
        type: 'dm.pinned',
        conversation,
        messageId: 'msg-1',
        userId: 'otro',
        pinnedAt: '2026-11-22T10:00:00.000Z',
        message,
        systemMessage: notice,
      }),
    );

    expect(result.current.messages.map((item) => item.messageId)).toEqual(['msg-1', 'notice-1']);
    expect(result.current.messages[0]?.pinned).toBe(true);
  });
});
