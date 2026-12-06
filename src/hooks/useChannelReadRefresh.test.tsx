import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, messagesApi } from '@discordia/core';
import type { MessagePage } from '@discordia/core';
import { useChannelReadRefresh } from './useChannelReadRefresh';

const page: MessagePage = { items: [], nextCursor: null, prevCursor: null };
afterEach(() => vi.restoreAllMocks());

describe('foreground channel read checks', () => {
  it('coalesces focus/visibility/retry while a check is pending and performs no initial N+1', async () => {
    let resolve!: (value: MessagePage) => void;
    const getHistory = vi.spyOn(messagesApi, 'getHistory').mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { result } = renderHook(() => useChannelReadRefresh('channel-a', vi.fn()));
    expect(getHistory).not.toHaveBeenCalled();
    fireEvent(window, new Event('focus'));
    fireEvent(document, new Event('visibilitychange'));
    await act(async () => {
      await result.current.refresh();
    });
    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(result.current.checking).toBe(true);
    await act(async () => resolve(page));
    expect(result.current.checking).toBe(false);
  });

  it('aborts old-channel checks and ignores late denial responses after changing channels', async () => {
    let reject!: (error: unknown) => void;
    const getHistory = vi
      .spyOn(messagesApi, 'getHistory')
      .mockReturnValueOnce(
        new Promise((_, fail) => {
          reject = fail;
        }),
      )
      .mockResolvedValue(page);
    const onForbidden = vi.fn();
    const { result, rerender } = renderHook(
      ({ channelId }) => useChannelReadRefresh(channelId, onForbidden),
      {
        initialProps: { channelId: 'channel-a' },
      },
    );
    fireEvent(window, new Event('focus'));
    const oldSignal = getHistory.mock.calls[0][2];
    rerender({ channelId: 'channel-b' });
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => reject(new ApiError('forbidden', 403, null)));
    expect(onForbidden).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    await act(async () => {
      await result.current.refresh();
    });
    expect(getHistory).toHaveBeenLastCalledWith('channel-b', { limit: 1 }, expect.any(AbortSignal));
  });

  it('cleans up listeners and requests on unmount', async () => {
    const getHistory = vi.spyOn(messagesApi, 'getHistory').mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useChannelReadRefresh('channel-a', vi.fn()));
    fireEvent(window, new Event('focus'));
    const signal = getHistory.mock.calls[0][2];
    unmount();
    expect(signal?.aborted).toBe(true);
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(getHistory).toHaveBeenCalledTimes(1));
  });

  it('keeps a network error during retry and ignores an obsolete grant after a newer denial', async () => {
    const getHistory = vi
      .spyOn(messagesApi, 'getHistory')
      .mockRejectedValueOnce(new Error('offline'));
    const onForbidden = vi.fn();
    const { result } = renderHook(() => useChannelReadRefresh('channel-a', onForbidden));
    await act(async () => {
      await result.current.refresh();
    });
    const error = result.current.error;
    expect(error).toBeTruthy();
    let resolveOld!: (value: MessagePage) => void;
    let rejectNew!: (error: unknown) => void;
    getHistory
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectNew = reject;
        }),
      );
    act(() => {
      void result.current.refresh();
    });
    expect(result.current.checking).toBe(true);
    expect(result.current.error).toBe(error);
    act(() => {
      void result.current.refresh(true);
    });
    await act(async () => rejectNew(new ApiError('forbidden', 403, null)));
    expect(onForbidden).toHaveBeenCalledTimes(1);
    await act(async () => resolveOld(page));
    expect(result.current.error).toBe(error);
    expect(result.current.checking).toBe(false);
  });
});
