import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import type {
  AnyNotificationHistoryItem,
  NotificationHistoryItem,
  NotificationHistoryResponse,
} from '../types/readState';
import { useNotificationHistory } from './useNotificationHistory';

const dm = (n: number): NotificationHistoryItem => ({
  id: `dm:m${n}`,
  type: 'dm',
  createdAt: new Date(Date.UTC(2026, 9, 19, 12, 60 - n)).toISOString(),
  read: false,
  conversationId: 'c1',
  messageId: `m${n}`,
  senderId: 'u1',
});

/** API falsa: cada llamada devuelve la próxima respuesta (o error) de la lista. */
const fakeApi = (
  ...responses: Array<NotificationHistoryResponse | Error | Promise<NotificationHistoryResponse>>
) => {
  const history = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  });
  return { history };
};

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};

describe('useNotificationHistory', () => {
  it('loads nothing until refresh, then the first page', async () => {
    const api = fakeApi({ items: [dm(1), dm(2)], nextCursor: 'next' });
    const { result } = renderHook(() => useNotificationHistory({ api }));

    expect(api.history).not.toHaveBeenCalled();
    expect(result.current.hasLoaded).toBe(false);

    act(() => result.current.refresh());
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.items).toEqual([dm(1), dm(2)]);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.hasLoaded).toBe(true);
    expect(api.history).toHaveBeenCalledWith({ limit: undefined }, expect.any(AbortSignal));
  });

  it('loadMore asks for the next cursor and appends until there is no more', async () => {
    const api = fakeApi(
      { items: [dm(1), dm(2)], nextCursor: 'page-2' },
      { items: [dm(3)], nextCursor: null },
    );
    const { result } = renderHook(() => useNotificationHistory({ api, limit: 2 }));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(3));

    expect(api.history).toHaveBeenLastCalledWith(
      { limit: 2, cursor: 'page-2' },
      expect.any(AbortSignal),
    );
    expect(result.current.hasMore).toBe(false);
    // Sin cursor, loadMore no pide nada.
    act(() => result.current.loadMore());
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('never duplicates items: a second loadMore while one is pending is ignored, and repeated ids are dropped', async () => {
    const pending = deferred<NotificationHistoryResponse>();
    const api = fakeApi({ items: [dm(1), dm(2)], nextCursor: 'page-2' }, pending.promise);
    const { result } = renderHook(() => useNotificationHistory({ api }));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => {
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(api.history).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingMore).toBe(true);

    // La página siguiente repite un ítem (llegó algo nuevo entre pedidos): no se duplica.
    await act(async () => pending.resolve({ items: [dm(2), dm(3), dm(3)], nextCursor: null }));

    expect(result.current.items.map((item) => item.id)).toEqual(['dm:m1', 'dm:m2', 'dm:m3']);
  });

  it('an empty history is loaded, without items nor more pages', async () => {
    const api = fakeApi({ items: [], nextCursor: null });
    const { result } = renderHook(() => useNotificationHistory({ api }));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.hasLoaded).toBe(true));

    expect(result.current.items).toEqual([]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('a failed first page shows the error and retry asks for it again', async () => {
    const api = fakeApi(new ApiError('Servicio no disponible', 503, null), {
      items: [dm(1)],
      nextCursor: null,
    });
    const { result } = renderHook(() => useNotificationHistory({ api }));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.items).toEqual([]);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toEqual([dm(1)]));
    expect(result.current.error).toBeNull();
    expect(api.history).toHaveBeenNthCalledWith(2, { limit: undefined }, expect.any(AbortSignal));
  });

  it('a failed next page keeps what was loaded and retry repeats that page', async () => {
    const api = fakeApi(
      { items: [dm(1)], nextCursor: 'page-2' },
      new TypeError('Failed to fetch'),
      { items: [dm(2)], nextCursor: null },
    );
    const { result } = renderHook(() => useNotificationHistory({ api }));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.items).toEqual([dm(1)]);
    expect(result.current.hasMore).toBe(true);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toEqual([dm(1), dm(2)]));
    expect(api.history).toHaveBeenLastCalledWith(
      { limit: undefined, cursor: 'page-2' },
      expect.any(AbortSignal),
    );
  });

  it('refresh replaces the list and ignores an older response that arrives late', async () => {
    const stale = deferred<NotificationHistoryResponse>();
    const api = fakeApi(stale.promise, { items: [dm(5)], nextCursor: null });
    const { result } = renderHook(() => useNotificationHistory({ api }));

    act(() => result.current.refresh());
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.items).toEqual([dm(5)]));

    await act(async () => stale.resolve({ items: [dm(1)], nextCursor: 'old' }));
    expect(result.current.items).toEqual([dm(5)]);
    expect(result.current.hasMore).toBe(false);
  });

  it('passes the requested types on every page and keeps ownership items', async () => {
    const ownership: AnyNotificationHistoryItem = {
      id: 'ownership:t1',
      type: 'ownership',
      kind: 'request',
      createdAt: '2026-12-05T10:00:00.000Z',
      read: false,
      serverId: 's1',
      transferId: 't1',
      actorId: 'owner',
      status: 'PENDING',
      resolvedAt: null,
    };
    const types = ['mention', 'dm', 'ownership'] as const;
    const api = fakeApi(
      { items: [ownership], nextCursor: 'page-2' } as unknown as NotificationHistoryResponse,
      { items: [dm(1)], nextCursor: null },
    );
    const { result } = renderHook(() =>
      useNotificationHistory<AnyNotificationHistoryItem>({ api, types }),
    );

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.items).toEqual([ownership]));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    expect(api.history).toHaveBeenNthCalledWith(
      1,
      { limit: undefined, types },
      expect.any(AbortSignal),
    );
    expect(api.history).toHaveBeenNthCalledWith(
      2,
      { limit: undefined, cursor: 'page-2', types },
      expect.any(AbortSignal),
    );
  });
});
