import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ApiError,
  clearServerRolesCache,
  clearServerPermissionsCache,
  serversApi,
  useRoleManagement,
  useRoleMembers,
  useServerRoles,
  useChannelPermissions,
  useMemberRoles,
} from '@discordia/core';
import { deferred, managementContext } from '../test/roleFixtures';
import { channelPermissionsSnapshot } from '../test/channelPermissionsFixtures';

let context = managementContext();
beforeEach(() => {
  clearServerRolesCache();
  clearServerPermissionsCache();
  context = managementContext();
  context.actor.isOwner = true;
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async () =>
    structuredClone(context),
  );
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server-a',
    permissions: [],
    canManage: true,
  });
  vi.spyOn(serversApi, 'setDefaultRole').mockImplementation(async (serverId, defaultRoleId) => {
    context.defaultRoleId = defaultRoleId;
    return { serverId, defaultRoleId };
  });
  vi.spyOn(serversApi, 'deleteRole').mockImplementation(async (_serverId, id) => {
    context.roles = context.roles.filter((role) => role.id !== id);
  });
  vi.spyOn(serversApi, 'listRoleMembers').mockResolvedValue({
    data: [],
    nextCursor: null,
    total: 0,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const open = () => renderHook(() => useRoleManagement('server-a'));
const ready = async (hook: ReturnType<typeof open>) =>
  waitFor(() => expect(hook.result.current.context).not.toBeNull());

it('sets, replaces and clears the default and refreshes capabilities without adding role assignments', async () => {
  const hook = open();
  await ready(hook);
  for (const id of ['members', 'Gestores', null]) {
    await act(async () => hook.result.current.setDefaultRole(id));
    expect(hook.result.current.context?.defaultRoleId).toBe(id);
  }
  expect(serversApi.getRoleManagementContext).toHaveBeenCalledTimes(4);
});

it('delete removes the shared mention entry and refreshes the compacted authoritative order', async () => {
  const old = deferred<{ data: typeof context.roles }>();
  vi.spyOn(serversApi, 'listRoles').mockReturnValue(old.promise);
  const mentions = renderHook(() => useServerRoles('server-a'));
  const hook = open();
  await ready(hook);
  await act(async () => hook.result.current.deleteRole('members'));
  await act(async () => old.resolve({ data: managementContext().roles }));
  expect(mentions.result.current.roles.some((role) => role.id === 'members')).toBe(false);
  expect(hook.result.current.context?.roles.some((role) => role.id === 'members')).toBe(false);
});

it('an old permissions PUT from an unmounted editor cannot resurrect a deleted role', async () => {
  const old = deferred<(typeof context.roles)[number]>();
  const obsolete = structuredClone(context.roles[2]);
  vi.spyOn(serversApi, 'updateRolePermissions').mockReturnValueOnce(old.promise);
  const previous = open();
  await ready(previous);
  let write!: Promise<unknown>;
  act(() => {
    write = previous.result.current.updatePermissions('members', []);
  });
  previous.unmount();
  const current = open();
  await ready(current);
  const mentions = renderHook(() => useServerRoles('server-a'));
  await act(async () => current.result.current.deleteRole('members'));
  await act(async () => {
    old.resolve(obsolete);
    await write;
  });
  expect(mentions.result.current.roles.some((role) => role.id === 'members')).toBe(false);
});

it('default conflicts refresh context, preserve the error code and do not claim success', async () => {
  const hook = open();
  await ready(hook);
  vi.mocked(serversApi.deleteRole).mockImplementation(async () => {
    context.defaultRoleId = 'members';
    throw new ApiError('default role', 409, { code: 'DEFAULT_ROLE_CANNOT_BE_DELETED' });
  });
  await act(async () => {
    await expect(hook.result.current.deleteRole('members')).rejects.toMatchObject({ status: 409 });
  });
  expect(hook.result.current.context?.defaultRoleId).toBe('members');
  expect(hook.result.current.roles.some((role) => role.id === 'members')).toBe(true);
});

it('paginates direct assignments, deduplicates pages and retains the first page after a recoverable error', async () => {
  const row = (id: string) => ({ membershipId: id, userId: `user-${id}`, joinedAt: '' });
  vi.mocked(serversApi.listRoleMembers).mockResolvedValueOnce({
    data: [row('a')],
    nextCursor: 'cursor',
    total: 2,
  });
  const hook = renderHook(() => useRoleMembers('server-a', 'members'));
  await waitFor(() => expect(hook.result.current.total).toBe(2));
  vi.mocked(serversApi.listRoleMembers).mockRejectedValueOnce(new Error('offline'));
  await act(async () => hook.result.current.loadMore());
  expect(hook.result.current.members.map((member) => member.membershipId)).toEqual(['a']);
  expect(hook.result.current.nextCursor).toBe('cursor');
  vi.mocked(serversApi.listRoleMembers).mockResolvedValueOnce({
    data: [row('a'), row('b')],
    nextCursor: null,
    total: 2,
  });
  await act(async () => hook.result.current.loadMore());
  expect(hook.result.current.members.map((member) => member.membershipId)).toEqual(['a', 'b']);
  expect(serversApi.listRoleMembers).toHaveBeenLastCalledWith(
    'server-a',
    'members',
    'cursor',
    expect.any(AbortSignal),
    50,
  );
});

it('ignores old pages after a role/server change and aborts pending reads', async () => {
  const old = deferred<{ data: []; nextCursor: null; total: number }>();
  vi.mocked(serversApi.listRoleMembers).mockReturnValueOnce(old.promise);
  const hook = renderHook(({ server, role }) => useRoleMembers(server, role), {
    initialProps: { server: 'server-a', role: 'a' },
  });
  hook.rerender({ server: 'server-b', role: 'b' });
  await waitFor(() => expect(hook.result.current.total).toBe(0));
  expect(vi.mocked(serversApi.listRoleMembers).mock.calls[0][3]?.aborted).toBe(true);
  await act(async () => old.resolve({ data: [], nextCursor: null, total: 99 }));
  expect(hook.result.current.total).toBe(0);
});

it('aborts administration after changing server and prevents old responses changing the new server', async () => {
  const old = deferred<void>();
  vi.mocked(serversApi.deleteRole).mockReturnValueOnce(old.promise);
  vi.mocked(serversApi.getRoleManagementContext).mockImplementation(async (id) =>
    managementContext(id),
  );
  const hook = renderHook(({ id }) => useRoleManagement(id), { initialProps: { id: 'server-a' } });
  await waitFor(() => expect(hook.result.current.context?.serverId).toBe('server-a'));
  let write!: Promise<unknown>;
  act(() => {
    write = hook.result.current.deleteRole('members').catch(() => null);
  });
  hook.rerender({ id: 'server-b' });
  await waitFor(() => expect(hook.result.current.context?.serverId).toBe('server-b'));
  await act(async () => {
    old.resolve();
    await write;
  });
  expect(hook.result.current.roles.some((role) => role.id === 'members')).toBe(true);
  expect(vi.mocked(serversApi.deleteRole).mock.calls[0][2]?.aborted).toBe(true);
});

it('invalidates open assignments and channel snapshots without discarding channel drafts', async () => {
  const snapshot = channelPermissionsSnapshot();
  const deletedId = snapshot.data[0].roleId;
  context.roles[2].id = deletedId;
  vi.spyOn(serversApi, 'getChannelPermissions').mockResolvedValue(snapshot);
  vi.spyOn(serversApi, 'getMemberRoles').mockResolvedValue({
    serverId: 'server-a',
    membershipId: 'membership',
    roles: [],
  });
  const hook = open();
  await ready(hook);
  const channel = renderHook(() =>
    useChannelPermissions('server-a', snapshot.channelId, 'TEXT', true),
  );
  const member = renderHook(() => useMemberRoles('server-a', 'membership', 'actor'));
  await waitFor(() => expect(channel.result.current.snapshot).not.toBeNull());
  await waitFor(() => expect(member.result.current.context).not.toBeNull());
  act(() => channel.result.current.setDraft(deletedId, { reset: true }));
  vi.mocked(serversApi.getChannelPermissions).mockResolvedValue({
    ...snapshot,
    version: snapshot.version + 1,
    data: snapshot.data.filter((role) => role.roleId !== deletedId),
  });
  await act(async () => hook.result.current.deleteRole(deletedId));
  await waitFor(() =>
    expect(channel.result.current.roles.some((role) => role.roleId === deletedId)).toBe(false),
  );
  expect(channel.result.current.drafts[deletedId]).toEqual({ reset: true });
  expect(channel.result.current.conflict).toBe(true);
  expect(channel.result.current.validation).toBeTruthy();
  expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(2);
});
