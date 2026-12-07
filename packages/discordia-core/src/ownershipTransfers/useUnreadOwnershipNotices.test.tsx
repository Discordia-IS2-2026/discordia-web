import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PropsWithChildren } from 'react';

import type { NotificationHistoryResponse, OwnershipHistoryItem } from '../types/readState';
import type { OwnershipTransferUpdatedEvent } from '../types/ownershipTransfer';
import { OwnershipTransfersContext } from './OwnershipTransfersProvider';
import type { OwnershipTransfersContextValue } from './OwnershipTransfersProvider';
import { useUnreadOwnershipNotices } from './useUnreadOwnershipNotices';

const notice = (
  id: string,
  read = false,
  overrides: Partial<OwnershipHistoryItem> = {},
): OwnershipHistoryItem => ({
  id: `ownership:${id}`,
  type: 'ownership',
  kind: 'request',
  createdAt: '2026-12-05T10:00:00.000Z',
  read,
  serverId: 's1',
  transferId: id,
  actorId: 'owner',
  status: 'PENDING',
  resolvedAt: null,
  ...overrides,
});

const page = (
  items: OwnershipHistoryItem[],
  nextCursor: string | null = null,
): NotificationHistoryResponse<OwnershipHistoryItem> => ({ items, nextCursor });

/** Provider falso: el contador y los `ownership_transfer.updated` se manejan a mano. */
function setup(
  initialUnread: number,
  ...responses: NotificationHistoryResponse<OwnershipHistoryItem>[]
) {
  const listeners = new Set<(event: OwnershipTransferUpdatedEvent) => void>();
  let unreadCount = initialUnread;
  const value = (): OwnershipTransfersContextValue => ({
    transfers: [],
    loading: false,
    loadError: false,
    pendingCount: 0,
    unreadCount,
    reload: vi.fn(),
    markRead: vi.fn(async () => undefined),
    onUpdated,
  });
  const onUpdated = (listener: (event: OwnershipTransferUpdatedEvent) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  let last = page([]);
  const api = {
    history: vi.fn(async () => {
      last = responses.shift() ?? last;
      return last;
    }),
  };
  const wrapper = ({ children }: PropsWithChildren) => (
    <OwnershipTransfersContext.Provider value={value()}>
      {children}
    </OwnershipTransfersContext.Provider>
  );
  const view = renderHook(() => useUnreadOwnershipNotices({ api }), { wrapper });
  const setUnread = (count: number) => {
    unreadCount = count;
    view.rerender();
  };
  const emitUpdated = () =>
    act(() =>
      listeners.forEach((listener) =>
        listener({
          transferId: 't1',
          serverId: 's1',
          status: 'PENDING',
          reason: null,
          unreadCount,
        }),
      ),
    );
  return { ...view, api, setUnread, emitUpdated, listeners };
}

describe('useUnreadOwnershipNotices', () => {
  it('without unread notices asks for nothing', () => {
    const { result, api } = setup(0);
    expect(result.current).toEqual({ notices: [], isLoading: false });
    expect(api.history).not.toHaveBeenCalled();
  });

  it('keeps only the unread ownership items of the history', async () => {
    const { result, api } = setup(
      2,
      page([notice('t1'), notice('t2', true), notice('t3', false, { kind: 'accepted' })]),
    );
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.notices.map((item) => item.transferId)).toEqual(['t1', 't3']);
    expect(api.history).toHaveBeenCalledWith(
      { limit: 50, cursor: undefined, types: ['ownership'] },
      expect.any(AbortSignal),
    );
  });

  it('follows the pages until it has as many as the counter says', async () => {
    const { result, api } = setup(
      2,
      page([notice('t1'), notice('t2', true)], 'page-2'),
      page([notice('t3')], 'page-3'),
    );

    await waitFor(() => expect(result.current.notices).toHaveLength(2));
    expect(api.history).toHaveBeenCalledTimes(2);
    expect(api.history).toHaveBeenLastCalledWith(
      { limit: 50, cursor: 'page-2', types: ['ownership'] },
      expect.any(AbortSignal),
    );
  });

  it('empties right away when the counter drops to 0 (ack, modal or mark all), without asking', async () => {
    const { result, api, setUnread } = setup(1, page([notice('t1')]));
    await waitFor(() => expect(result.current.notices).toHaveLength(1));
    const calls = api.history.mock.calls.length;

    setUnread(0);

    expect(result.current.notices).toEqual([]);
    expect(api.history).toHaveBeenCalledTimes(calls);
  });

  it('reloads when the counter changes and on ownership_transfer.updated', async () => {
    const { result, api, setUnread, emitUpdated } = setup(
      1,
      page([notice('t1')]),
      page([notice('t1'), notice('t2')]),
      page([notice('t2')]),
    );
    await waitFor(() => expect(result.current.notices).toHaveLength(1));

    setUnread(2);
    await waitFor(() => expect(result.current.notices).toHaveLength(2));

    // Mismo contador, otro contenido (una resuelta y otra nueva).
    emitUpdated();
    await waitFor(() =>
      expect(result.current.notices.map((item) => item.transferId)).toEqual(['t2']),
    );
    expect(api.history).toHaveBeenCalledTimes(3);
  });

  it('a failed request keeps the list and never throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result, api, emitUpdated } = setup(1, page([notice('t1')]));
    await waitFor(() => expect(result.current.notices).toHaveLength(1));
    api.history.mockRejectedValueOnce(new Error('down'));

    emitUpdated();

    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(result.current.notices).toHaveLength(1);
    expect(result.current.isLoading).toBe(false);
    warn.mockRestore();
  });

  it('stops listening on unmount', () => {
    const { unmount, listeners } = setup(0);
    expect(listeners.size).toBe(1);
    unmount();
    expect(listeners.size).toBe(0);
  });
});
