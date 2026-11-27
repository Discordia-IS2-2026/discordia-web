import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import type { ServerMediaItem, ServerMediaKind } from '../types/message';
import { useServerMedia } from './useServerMedia';

const item = (name: string, messageId = `msg-${name}`): ServerMediaItem => ({
  messageId,
  channelId: 'channel',
  authorId: 'author',
  createdAt: '2026-11-25T10:00:00.000Z',
  attachment: { url: `http://media/attachment/${name}`, name, contentType: 'image/png', sizeBytes: 10 },
});

let list: ReturnType<typeof vi.spyOn<typeof messagesApi, 'listServerMedia'>>;
beforeEach(() => {
  list = vi.spyOn(messagesApi, 'listServerMedia');
});
afterEach(() => vi.restoreAllMocks());

describe('useServerMedia', () => {
  it('carga la primera página de la pestaña al montarse', async () => {
    list.mockResolvedValueOnce({ items: [item('a')], nextCursor: null });

    const { result } = renderHook(() => useServerMedia('server', 'image'));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items.map((i) => i.attachment.name)).toEqual(['a']);
    expect(list).toHaveBeenCalledWith('server', { kind: 'image', cursor: undefined }, expect.any(AbortSignal));
  });

  it('pagina con loadMore sin repetir ítems', async () => {
    list
      .mockResolvedValueOnce({ items: [item('a'), item('b')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [item('b'), item('c')], nextCursor: null });

    const { result } = renderHook(() => useServerMedia('server', 'image'));
    await waitFor(() => expect(result.current.nextCursor).toBe('c1'));
    await act(() => result.current.loadMore());

    expect(result.current.items.map((i) => i.attachment.name)).toEqual(['a', 'b', 'c']);
    expect(result.current.nextCursor).toBeNull();
    expect(list.mock.calls[1]![1]).toEqual({ kind: 'image', cursor: 'c1' });
  });

  it('sigue sola las páginas vacías con cursor', async () => {
    list
      .mockResolvedValueOnce({ items: [], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [item('a')], nextCursor: null });

    const { result } = renderHook(() => useServerMedia('server', 'file'));

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('al cambiar de pestaña descarta lo anterior y carga la nueva', async () => {
    list
      .mockResolvedValueOnce({ items: [item('foto')], nextCursor: null })
      .mockResolvedValueOnce({ items: [item('clip')], nextCursor: null });

    const { result, rerender } = renderHook(({ kind }) => useServerMedia('server', kind), {
      initialProps: { kind: 'image' as ServerMediaKind },
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    rerender({ kind: 'video' });
    expect(result.current.items).toEqual([]);
    await waitFor(() => expect(result.current.items.map((i) => i.attachment.name)).toEqual(['clip']));
    expect(list.mock.calls[1]![1]).toEqual({ kind: 'video', cursor: undefined });
  });

  it('muestra el error y reintenta; sin acceso vacía la lista', async () => {
    list
      .mockRejectedValueOnce(new ApiError('caído', 503, null))
      .mockResolvedValueOnce({ items: [item('a')], nextCursor: 'c1' })
      .mockRejectedValueOnce(new ApiError('sin acceso', 403, null));

    const { result } = renderHook(() => useServerMedia('server', 'image'));
    await waitFor(() => expect(result.current.error).toBeTruthy());

    await act(() => result.current.retry());
    expect(result.current.error).toBeNull();
    expect(result.current.items).toHaveLength(1);

    await act(() => result.current.loadMore());
    expect(result.current.error).toBeTruthy();
    expect(result.current.items).toEqual([]);
  });
});
