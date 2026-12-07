import { act, cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, serversApi } from '@discordia/core';
import type * as Core from '@discordia/core';
import type { VisibleChannel as Channel } from '@discordia/core';
import { deferred } from '../test/roleFixtures';
import { useServerChannels } from './useServerChannels';

vi.mock('@discordia/core', async (importOriginal) => ({
  ...(await importOriginal<typeof Core>()),
  useServerOrderRealtime: () => {},
  subscribeChannelAccessChanges: () => () => {},
}));

const channel: Channel = {
  id: 'channel-a',
  serverId: 'server-a',
  name: 'general',
  type: 'TEXT',
  topic: null,
  categoryId: null,
  position: 0,
  createdAt: '',
  effectivePermissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
};
const readOnly = { ...channel, effectivePermissions: ['VIEW_CHANNEL'] };
const callbacks = { onAccessLost: vi.fn(), onSuspended: vi.fn(), onChannelDenied: vi.fn() };
const initialProps = { serverId: 'server-a', userId: 'user-a', sessionKey: 'session-a' };
const open = () =>
  renderHook((props) => useServerChannels({ ...props, ...callbacks }), { initialProps });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(serversApi, 'listChannels').mockResolvedValue([channel]);
  vi.spyOn(serversApi, 'listCategories').mockResolvedValue([]);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('distinguishes initial loading from background refresh and preserves the last permissions', async () => {
  const initial = deferred<Channel[]>();
  vi.mocked(serversApi.listChannels).mockReturnValueOnce(initial.promise);
  const hook = open();
  expect(hook.result.current.hasSnapshot).toBe(false);
  expect(hook.result.current.isLoading).toBe(true);
  expect(hook.result.current.channels).toEqual([]);
  await act(async () => initial.resolve([channel]));
  const next = deferred<Channel[]>();
  vi.mocked(serversApi.listChannels).mockReturnValueOnce(next.promise);
  fireEvent(window, new Event('focus'));
  fireEvent(document, new Event('visibilitychange'));
  expect(serversApi.listChannels).toHaveBeenCalledTimes(2);
  expect(hook.result.current.isLoading).toBe(false);
  expect(hook.result.current.isRefreshing).toBe(true);
  expect(hook.result.current.hasSnapshot).toBe(true);
  expect(hook.result.current.channels).toEqual([channel]);
  await act(async () => next.resolve([readOnly]));
  expect(hook.result.current.channels).toEqual([readOnly]);
  expect(hook.result.current.isRefreshing).toBe(false);
});

it.each(['serverId', 'userId', 'sessionKey'] as const)(
  'never reuses permissions or accepts a late denial after changing %s',
  async (key) => {
    const hook = open();
    await waitFor(() => expect(hook.result.current.hasSnapshot).toBe(true));
    let rejectOld!: (reason: unknown) => void;
    const old = {
      promise: new Promise<Channel[]>((_, reject) => {
        rejectOld = reject;
      }),
    };
    const next = deferred<Channel[]>();
    vi.mocked(serversApi.listChannels)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(next.promise);
    fireEvent(window, new Event('focus'));
    const oldSignal = vi.mocked(serversApi.listChannels).mock.calls[1][1];
    const props = { ...initialProps, [key]: 'changed' };
    hook.rerender(props);
    expect(hook.result.current.hasSnapshot).toBe(false);
    expect(hook.result.current.channels).toEqual([]);
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => rejectOld(new ApiError('forbidden', 403, null)));
    expect(callbacks.onAccessLost).not.toHaveBeenCalled();
    expect(hook.result.current.hasSnapshot).toBe(false);
    await act(async () => next.resolve([{ ...readOnly, serverId: props.serverId }]));
    expect(hook.result.current.channels).toEqual([{ ...readOnly, serverId: props.serverId }]);
  },
);

it('does not let an older grant overwrite a newer revocation', async () => {
  const hook = open();
  await waitFor(() => expect(hook.result.current.hasSnapshot).toBe(true));
  const old = deferred<Channel[]>();
  const next = deferred<Channel[]>();
  vi.mocked(serversApi.listChannels)
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(next.promise);
  fireEvent(window, new Event('focus'));
  let forced!: Promise<boolean>;
  act(() => {
    forced = hook.result.current.refresh(true);
  });
  await act(async () => {
    next.resolve([readOnly]);
    await forced;
  });
  await act(async () => old.resolve([channel]));
  expect(hook.result.current.channels).toEqual([readOnly]);
  expect(hook.result.current.error).toBeNull();
});

it('keeps the snapshot and error through a network retry, clearing the error only on success', async () => {
  const hook = open();
  await waitFor(() => expect(hook.result.current.hasSnapshot).toBe(true));
  vi.mocked(serversApi.listChannels).mockRejectedValueOnce(new Error('offline'));
  await act(async () => {
    expect(await hook.result.current.refresh()).toBe(false);
  });
  const error = hook.result.current.error;
  expect(error).toBeTruthy();
  expect(hook.result.current.channels).toEqual([channel]);
  const next = deferred<Channel[]>();
  vi.mocked(serversApi.listChannels).mockReturnValueOnce(next.promise);
  act(() => {
    void hook.result.current.refresh();
  });
  expect(hook.result.current.error).toBe(error);
  expect(hook.result.current.hasSnapshot).toBe(true);
  await act(async () => next.resolve([channel]));
  expect(hook.result.current.error).toBeNull();
});

it('invalidates the snapshot on explicit access revocation instead of treating it as a network failure', async () => {
  const hook = open();
  await waitFor(() => expect(hook.result.current.hasSnapshot).toBe(true));
  vi.mocked(serversApi.listChannels).mockRejectedValueOnce(new ApiError('forbidden', 403, null));
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.hasSnapshot).toBe(false);
  expect(hook.result.current.channels).toEqual([]);
  expect(callbacks.onAccessLost).toHaveBeenCalledTimes(1);
});
