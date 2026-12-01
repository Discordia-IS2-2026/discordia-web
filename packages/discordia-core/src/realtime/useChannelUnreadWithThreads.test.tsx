import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { clearThreadCache, getThreadCached, useThreadLookup } from '../notifications/channelPlaces';
import type { Channel, ThreadChannel } from '../types/server';
import { UnreadContext } from './UnreadContext';
import type { UnreadContextValue } from './UnreadContext';
import { useChannelUnreadWithThreads } from './useChannelUnreadWithThreads';

const channel = (id: string): Channel => ({
  id,
  serverId: 's1',
  name: id,
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '2026-11-01T00:00:00.000Z',
});
const thread = (id: string, parentChannelId: string) =>
  ({ ...channel(id), type: 'THREAD', parentChannelId }) as unknown as ThreadChannel;

const api = (threads: Record<string, ThreadChannel | Error>) => ({
  getThread: vi.fn(async (_serverId: string, id: string) => {
    const found = threads[id];
    if (!found) throw new ApiError('thread not found', 404, null);
    if (found instanceof Error) throw found;
    return found;
  }),
});

/** UnreadProvider falso: entradas sin leer (id → menciones) del servidor s1. */
const unread = (entries: Record<string, number>) =>
  ({
    unreadByServer: [
      {
        serverId: 's1',
        channels: Object.entries(entries).map(([channelId, mentionCount]) => ({
          channelId,
          lastMessageId: 'm',
          lastMessageAt: '2026-11-30T10:00:00.000Z',
          mentionCount,
        })),
      },
    ],
    isChannelUnread: (id: string) => id in entries,
    channelMentionCount: (id: string) => entries[id] ?? 0,
  }) as unknown as UnreadContextValue;

const wrapperFor =
  (value: UnreadContextValue) =>
  ({ children }: { children: ReactNode }) => (
    <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>
  );

beforeEach(() => clearThreadCache());

describe('useChannelUnreadWithThreads', () => {
  it('adds each thread to its parent, keeps the own state and ignores what is not a thread', async () => {
    const fake = api({ t1: thread('t1', 'c1'), t2: thread('t2', 'c1') });
    const channels = [channel('c1'), channel('c2')];
    const { result } = renderHook(
      () => useChannelUnreadWithThreads('s1', channels, { api: fake }),
      { wrapper: wrapperFor(unread({ c1: 1, t1: 2, t2: 0, gone: 5 })) },
    );

    await waitFor(() => expect(result.current('c1').mentions).toBe(3));
    expect(result.current('c1')).toEqual({
      unread: true,
      mentions: 3,
      threads: { unread: true, mentions: 2 },
    });
    expect(result.current('c2')).toEqual({
      unread: false,
      mentions: 0,
      threads: { unread: false, mentions: 0 },
    });
    // Un pedido por hilo (y por el id que no es un hilo), nunca por canal de la lista.
    expect(fake.getThread.mock.calls.map(([, id]) => id).sort()).toEqual(['gone', 't1', 't2']);
  });

  it('does not ask again on later renders, nor for a thread already in the cache', async () => {
    const fake = api({ t1: thread('t1', 'c1') });
    await getThreadCached('s1', 't1', { api: fake });
    const channels = [channel('c1')];
    const { result, rerender } = renderHook(
      () => useChannelUnreadWithThreads('s1', channels, { api: fake }),
      { wrapper: wrapperFor(unread({ t1: 1 })) },
    );
    expect(result.current('c1').mentions).toBe(1);
    rerender();
    rerender();
    expect(fake.getThread).toHaveBeenCalledTimes(1);
  });
});

describe('useThreadLookup', () => {
  it('pending while getThread is running; then thread, not-thread or failed', async () => {
    const fake = api({ t1: thread('t1', 'c1'), offline: new Error('offline') });
    const lookup = (id: string) =>
      renderHook(() => useThreadLookup('s1', id, { api: fake })).result;

    const isThread = lookup('t1');
    expect(isThread.current).toBe('pending');
    await waitFor(() => expect(isThread.current).toBe('thread'));

    const notThread = lookup('c9');
    await waitFor(() => expect(notThread.current).toBe('not-thread'));

    const failed = lookup('offline');
    await waitFor(() => expect(failed.current).toBe('failed'));

    // Lo confirmado se sabe en el mismo render, y comparte la consulta.
    expect(lookup('t1').current).toBe('thread');
    expect(fake.getThread.mock.calls.filter(([, id]) => id === 't1')).toHaveLength(1);
  });

  it('disabled: undefined and no request', () => {
    const fake = api({});
    const { result } = renderHook(() => useThreadLookup('s1', 't1', { enabled: false, api: fake }));
    expect(result.current).toBeUndefined();
    expect(fake.getThread).not.toHaveBeenCalled();
  });
});
