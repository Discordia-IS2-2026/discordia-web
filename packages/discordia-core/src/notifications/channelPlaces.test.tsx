import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import type { Channel, ThreadChannel, VisibleChannel } from '../types/server';
import {
  clearThreadCache,
  formatChannelPlace,
  getThreadCached,
  useChannelPlaces,
} from './channelPlaces';

const channel = (id: string, name: string, serverId = 's1'): VisibleChannel =>
  ({
    id,
    serverId,
    name,
    type: 'TEXT',
    topic: null,
    categoryId: null,
    position: 0,
    createdAt: '2026-11-01T00:00:00.000Z',
  }) as unknown as VisibleChannel;

const thread = (id: string, name: string, parentChannelId: string): ThreadChannel =>
  ({ ...channel(id, name), type: 'THREAD', parentChannelId }) as unknown as ThreadChannel;

/** API falsa: listChannels por servidor y getThread por id (un Error = falla). */
const fakeApi = (
  lists: Record<string, VisibleChannel[] | Error>,
  threads: Record<string, ThreadChannel | Error>,
) => ({
  listChannels: vi.fn(async (serverId: string) => {
    const list = lists[serverId];
    if (!list || list instanceof Error) throw list ?? new Error('unknown server');
    return list;
  }),
  getThread: vi.fn(async (_serverId: string, threadId: string) => {
    const found = threads[threadId];
    if (!found) throw new ApiError('thread not found', 404, null);
    if (found instanceof Error) throw found;
    return found;
  }),
});

beforeEach(() => clearThreadCache());

describe('formatChannelPlace', () => {
  it('channel, thread with its parent, unknown thread, and the usual text while loading', () => {
    expect(formatChannelPlace({ kind: 'channel', channelName: 'general' })).toBe('#general');
    expect(
      formatChannelPlace({
        kind: 'thread',
        threadName: 'Plan',
        parentChannelId: 'c1',
        parentName: 'general',
      }),
    ).toBe('Plan · #general');
    expect(
      formatChannelPlace({
        kind: 'thread',
        threadName: 'Plan',
        parentChannelId: 'c1',
        parentName: null,
      }),
    ).toBe('Plan · #canal');
    expect(formatChannelPlace({ kind: 'unknown-thread' })).toBe('un hilo');
    expect(formatChannelPlace(undefined)).toBe('#canal');
  });
});

describe('useChannelPlaces', () => {
  it('a loaded channel needs no request', () => {
    const api = fakeApi({}, {});
    const items = [{ serverId: 's1', channelId: 'c1' }];
    const known: Channel[] = [channel('c1', 'general')];
    const { result } = renderHook(() => useChannelPlaces(items, known, { api }));
    expect(result.current('c1')).toEqual({ kind: 'channel', channelName: 'general' });
    expect(api.listChannels).not.toHaveBeenCalled();
    expect(api.getThread).not.toHaveBeenCalled();
  });

  it('an id that is not in the server channels resolves as a thread with its parent name', async () => {
    const api = fakeApi({ s1: [channel('c1', 'general')] }, { t1: thread('t1', 'Plan', 'c1') });
    const items = [{ serverId: 's1', channelId: 't1' }];
    const { result } = renderHook(() => useChannelPlaces(items, [], { api }));

    expect(result.current('t1')).toBeUndefined();
    await waitFor(() =>
      expect(result.current('t1')).toEqual({
        kind: 'thread',
        threadName: 'Plan',
        parentChannelId: 'c1',
        parentName: 'general',
      }),
    );
    expect(api.listChannels).toHaveBeenCalledTimes(1);
    expect(api.getThread).toHaveBeenCalledWith('s1', 't1');
  });

  it('getThread is cached by id: a second consumer does not ask again', async () => {
    const api = fakeApi({ s1: [channel('c1', 'general')] }, { t1: thread('t1', 'Plan', 'c1') });
    const items = [{ serverId: 's1', channelId: 't1' }];
    const first = renderHook(() => useChannelPlaces(items, [], { api }));
    await waitFor(() => expect(first.result.current('t1')?.kind).toBe('thread'));
    const second = renderHook(() => useChannelPlaces(items, [], { api }));
    await waitFor(() => expect(second.result.current('t1')?.kind).toBe('thread'));
    expect(api.getThread).toHaveBeenCalledTimes(1);
  });

  it('a thread that no longer exists is "un hilo" and stays cached', async () => {
    const api = fakeApi({ s1: [channel('c1', 'general')] }, {});
    const items = [{ serverId: 's1', channelId: 'gone' }];
    const { result } = renderHook(() => useChannelPlaces(items, [], { api }));
    await waitFor(() => expect(result.current('gone')).toEqual({ kind: 'unknown-thread' }));
    expect(await getThreadCached('s1', 'gone', { api })).toBeNull();
    expect(api.getThread).toHaveBeenCalledTimes(1);
  });

  it('a network error is "un hilo" too, but it is asked again later', async () => {
    const api = fakeApi({ s1: [channel('c1', 'general')] }, { t1: new Error('offline') });
    const items = [{ serverId: 's1', channelId: 't1' }];
    const { result } = renderHook(() => useChannelPlaces(items, [], { api }));
    await waitFor(() => expect(result.current('t1')).toEqual({ kind: 'unknown-thread' }));
    await getThreadCached('s1', 't1', { api });
    expect(api.getThread).toHaveBeenCalledTimes(2);
  });

  it('without the server channel list it does not guess (the usual text)', async () => {
    const api = fakeApi({ s1: new Error('offline') }, { t1: thread('t1', 'Plan', 'c1') });
    const items = [{ serverId: 's1', channelId: 't1' }];
    const { result } = renderHook(() => useChannelPlaces(items, [], { api }));
    await waitFor(() => expect(api.listChannels).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current('t1')).toBeUndefined();
    expect(api.getThread).not.toHaveBeenCalled();
  });

  it('a new unknown id lists its server again (a channel created later is not a thread)', async () => {
    const lists: Record<string, VisibleChannel[]> = { s1: [channel('c1', 'general')] };
    const api = fakeApi(lists, {});
    const { result, rerender } = renderHook(({ items }) => useChannelPlaces(items, [], { api }), {
      initialProps: { items: [{ serverId: 's1', channelId: 'c1' }] },
    });
    await waitFor(() => expect(result.current('c1')?.kind).toBe('channel'));

    lists.s1 = [channel('c1', 'general'), channel('c2', 'nuevo')];
    rerender({ items: [{ serverId: 's1', channelId: 'c2' }] });
    await waitFor(() =>
      expect(result.current('c2')).toEqual({ kind: 'channel', channelName: 'nuevo' }),
    );
    expect(api.listChannels).toHaveBeenCalledTimes(2);
    expect(api.getThread).not.toHaveBeenCalled();
  });
});
