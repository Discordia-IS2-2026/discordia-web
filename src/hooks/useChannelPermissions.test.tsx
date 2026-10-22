import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, serversApi, useChannelPermissions } from '@discordia/core';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';
import { deferred } from '../test/roleFixtures';

beforeEach(() => {
  vi.spyOn(serversApi, 'getChannelPermissions').mockImplementation(async (_server, id) =>
    channelPermissionsSnapshot(id),
  );
  vi.spyOn(serversApi, 'batchChannelPermissions').mockImplementation(async (_server, id) => ({
    ...channelPermissionsSnapshot(id),
    version: 6,
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const open = () => renderHook(() => useChannelPermissions('server-a', 'channel-a', 'TEXT', true));
const ready = async (hook: ReturnType<typeof open>) =>
  waitFor(() => expect(hook.result.current.snapshot?.version).toBe(5));

it('preserves multi-role drafts, defers resets, sends one batch and adopts the confirmed version', async () => {
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  act(() =>
    hook.result.current.setDraft('role-1', { allow: ['SEND_MESSAGES'], deny: ['VIEW_CHANNEL'] }),
  );
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
  await act(async () => {
    await hook.result.current.save();
  });
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledWith(
    'server-a',
    'channel-a',
    {
      expectedVersion: 5,
      changes: [
        { roleId: 'role-0', reset: true },
        { roleId: 'role-1', allow: ['SEND_MESSAGES'], deny: ['VIEW_CHANNEL'] },
      ],
    },
    expect.any(AbortSignal),
  );
  expect(hook.result.current.snapshot?.version).toBe(6);
  expect(hook.result.current.dirty).toBe(false);
});

it.each([400, 403, 404, 500])(
  'preserves drafts on HTTP %s and cancel never sends a write',
  async (status) => {
    vi.mocked(serversApi.batchChannelPermissions).mockRejectedValue(
      new ApiError('private SQL', status, null),
    );
    const hook = open();
    await ready(hook);
    act(() => hook.result.current.setDraft('role-0', { reset: true }));
    await act(async () => {
      expect(await hook.result.current.save()).toBe(false);
    });
    expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
    expect(hook.result.current.snapshot?.version).toBe(5);
    expect(hook.result.current.error).not.toContain('private SQL');
    act(() => hook.result.current.cancel());
    expect(hook.result.current.dirty).toBe(false);
    expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  },
);

it('keeps conflict drafts and blocks refresh/retry until explicit discard and reload', async () => {
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValue(
    new ApiError('conflict', 409, { code: 'CHANNEL_PERMISSIONS_VERSION_CONFLICT' }),
  );
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  await act(async () => {
    await hook.result.current.save();
  });
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValue({
    ...channelPermissionsSnapshot(),
    version: 7,
  });
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.snapshot?.version).toBe(5);
  expect(serversApi.getChannelPermissions).toHaveBeenCalledTimes(1);
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  await act(async () => {
    expect(await hook.result.current.save()).toBe(false);
  });
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  await act(async () => {
    await hook.result.current.refresh(true);
  });
  expect(hook.result.current.snapshot?.version).toBe(7);
  expect(hook.result.current.dirty).toBe(false);
  expect(hook.result.current.conflict).toBe(false);
});

it('blocks duplicate saves, aborts old scopes and ignores delayed old-channel responses', async () => {
  const old = deferred<ReturnType<typeof channelPermissionsSnapshot>>();
  vi.mocked(serversApi.batchChannelPermissions).mockReturnValue(old.promise);
  const hook = renderHook(({ id }) => useChannelPermissions('server-a', id, 'TEXT', true), {
    initialProps: { id: 'channel-a' },
  });
  await waitFor(() => expect(hook.result.current.snapshot?.version).toBe(5));
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  let write!: Promise<boolean>;
  act(() => {
    write = hook.result.current.save();
  });
  await act(async () => {
    expect(await hook.result.current.save()).toBe(false);
  });
  hook.rerender({ id: 'channel-b' });
  await waitFor(() => expect(hook.result.current.snapshot?.channelId).toBe('channel-b'));
  expect(vi.mocked(serversApi.batchChannelPermissions).mock.calls[0][3]?.aborted).toBe(true);
  await act(async () => {
    old.resolve({ ...channelPermissionsSnapshot('channel-a'), version: 6 });
    await write;
  });
  expect(hook.result.current.snapshot?.channelId).toBe('channel-b');
  expect(hook.result.current.dirty).toBe(false);
});

it('does not misclassify unrelated 409 errors as version conflicts or retry automatically', async () => {
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValueOnce(
    new ApiError('conflict', 409, { code: 'OTHER_CONFLICT' }),
  );
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  await act(async () => {
    await hook.result.current.save();
  });
  expect(hook.result.current.conflict).toBe(false);
  expect(hook.result.current.snapshot?.version).toBe(5);
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
  await act(async () => {
    await hook.result.current.save();
  });
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(2);
});

it('retains the conflict and its draft if the confirmed reload fails', async () => {
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValue(
    new ApiError('conflict', 409, { code: 'CHANNEL_PERMISSIONS_VERSION_CONFLICT' }),
  );
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  await act(async () => {
    await hook.result.current.save();
  });
  vi.mocked(serversApi.getChannelPermissions).mockRejectedValue(new TypeError('Failed to fetch'));
  await act(async () => {
    await hook.result.current.refresh(true);
  });
  expect(hook.result.current.conflict).toBe(true);
  expect(hook.result.current.snapshot?.version).toBe(5);
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  await act(async () => {
    expect(await hook.result.current.save()).toBe(false);
  });
  expect(serversApi.batchChannelPermissions).toHaveBeenCalledTimes(1);
});

it('never loads for unauthorized actors; remote hierarchy refresh keeps drafts and detects vanished roles', async () => {
  const denied = renderHook(() => useChannelPermissions('server-a', 'channel-a', 'TEXT', false));
  expect(serversApi.getChannelPermissions).not.toHaveBeenCalled();
  denied.unmount();
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  const remote = channelPermissionsSnapshot();
  remote.data.reverse();
  remote.data[0].position = 10;
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValue(remote);
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.roles[0].roleId).toBe('role-1');
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  remote.data = remote.data.filter((r) => r.roleId !== 'role-0');
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.validation).toMatch(/ya no está disponible/);
});

it('ignores delayed old GET responses and never overwrites a dirty baseline on refresh', async () => {
  const old = deferred<ReturnType<typeof channelPermissionsSnapshot>>();
  vi.mocked(serversApi.getChannelPermissions).mockReturnValueOnce(old.promise);
  const hook = renderHook(
    ({ serverId, channelId }) => useChannelPermissions(serverId, channelId, 'TEXT', true),
    {
      initialProps: { serverId: 'server-a', channelId: 'channel-a' },
    },
  );
  hook.rerender({ serverId: 'server-b', channelId: 'channel-b' });
  expect(vi.mocked(serversApi.getChannelPermissions).mock.calls[0][2]?.aborted).toBe(true);
  await waitFor(() => expect(hook.result.current.snapshot?.channelId).toBe('channel-b'));
  await act(async () => old.resolve(channelPermissionsSnapshot('channel-a')));
  expect(hook.result.current.snapshot?.channelId).toBe('channel-b');
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValueOnce({
    ...channelPermissionsSnapshot('channel-b'),
    version: 9,
  });
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.snapshot?.version).toBe(5);
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  expect(hook.result.current.conflict).toBe(true);
});

it('preserves drafts after a network failure and blocks oversized payloads before any HTTP write', async () => {
  const giantId = 'é'.repeat(9000);
  const snapshot = channelPermissionsSnapshot();
  snapshot.data[1].roleId = giantId;
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValue(snapshot);
  const hook = open();
  await ready(hook);
  act(() => hook.result.current.setDraft(giantId, { allow: ['VIEW_CHANNEL'], deny: [] }));
  await act(async () => {
    expect(await hook.result.current.save()).toBe(false);
  });
  expect(hook.result.current.validation).toMatch(/16 KiB/);
  expect(serversApi.batchChannelPermissions).not.toHaveBeenCalled();
  act(() => hook.result.current.cancel());
  act(() => hook.result.current.setDraft('role-0', { reset: true }));
  vi.mocked(serversApi.batchChannelPermissions).mockRejectedValue(new TypeError('Failed to fetch'));
  await act(async () => {
    expect(await hook.result.current.save()).toBe(false);
  });
  expect(hook.result.current.drafts['role-0']).toEqual({ reset: true });
  expect(hook.result.current.error).toMatch(/Tu borrador se conserva/);
});
