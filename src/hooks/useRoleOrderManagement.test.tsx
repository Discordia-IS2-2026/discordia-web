import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import {
  clearServerRolesCache,
  clearServerPermissionsCache,
  roleManagementRevision,
  serversApi,
  useRoleManagement,
  useServerRoles,
} from '@discordia/core';
import { hierarchyContext, deferred } from '../test/roleFixtures';

beforeEach(() => {
  clearServerRolesCache();
  clearServerPermissionsCache();
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server-a',
    permissions: [],
    canManage: false,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('publishes the confirmed full order to the shared mention cache and refreshes capabilities', async () => {
  let context = hierarchyContext();
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockImplementation(async () => structuredClone(context));
  const list = vi.spyOn(serversApi, 'listRoles');
  const put = vi.spyOn(serversApi, 'reorderRoles').mockImplementation(async (_sid, ids) => {
    context = {
      ...context,
      roles: ids.map((id, index) => ({
        ...context.roles.find((role) => role.id === id)!,
        position: 4 - index,
        capabilities: { ...context.roles[0]!.capabilities, canReorder: false },
      })),
    };
    context.actor.reorderablePositions = [];
    return { data: context.roles };
  });
  const management = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(management.result.current.context).not.toBeNull());
  const mentions = renderHook(() => useServerRoles('server-a'));
  const ids = context.roles.map((role) => role.id).reverse();
  const revision = roleManagementRevision(management.result.current.context!);
  await act(async () => {
    await management.result.current.reorderRoles(ids, revision);
  });
  expect(put).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(3); // Initial, preflight, post-commit.
  expect(list).not.toHaveBeenCalled();
  expect(mentions.result.current.roles.map((role) => role.id)).toEqual(ids);
  expect(management.result.current.context?.actor.reorderablePositions).toEqual([]);
});

it('rejects remote additions and malformed full sets before PUT', async () => {
  const context = hierarchyContext();
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockImplementation(async () => structuredClone(context));
  const put = vi.spyOn(serversApi, 'reorderRoles');
  const management = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(management.result.current.context).not.toBeNull());
  const revision = roleManagementRevision(management.result.current.context!);
  for (const ids of [['Bajo'], ['Bajo', 'Bajo', 'Alto', 'Superior', 'Medio']]) {
    await act(async () => {
      await expect(management.result.current.reorderRoles(ids, revision)).rejects.toMatchObject({
        status: 400,
      });
    });
  }
  context.roles.push({ ...context.roles[0]!, id: 'new', position: 5 });
  await act(async () => {
    await expect(management.result.current.reorderRoles(['Bajo'], revision)).rejects.toMatchObject({
      status: 409,
    });
  });
  expect(put).not.toHaveBeenCalled();
  expect(get.mock.calls.length).toBeGreaterThan(1);
});

it('aborts a pending order write on server change and never replaces the new server state', async () => {
  const first = hierarchyContext(),
    second = hierarchyContext(true, 'server-b');
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async (id) =>
    structuredClone(id === 'server-a' ? first : second),
  );
  const pending = deferred<{ data: typeof first.roles }>();
  const put = vi.spyOn(serversApi, 'reorderRoles').mockReturnValue(pending.promise);
  const { result, rerender } = renderHook(({ id }) => useRoleManagement(id), {
    initialProps: { id: 'server-a' },
  });
  await waitFor(() => expect(result.current.context).not.toBeNull());
  let operation!: ReturnType<typeof result.current.reorderRoles>;
  act(() => {
    operation = result.current.reorderRoles(
      first.roles.map((role) => role.id).reverse(),
      roleManagementRevision(first),
    );
  });
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  const signal = put.mock.calls[0]![2]!;
  rerender({ id: 'server-b' });
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(result.current.context?.serverId).toBe('server-b'));
  await act(async () => {
    pending.resolve({ data: first.roles });
    await operation;
  });
  expect(result.current.roles.every((role) => role.serverId === 'server-b')).toBe(true);
  expect(result.current.context?.serverId).toBe('server-b');
});

it('keeps a confirmed order in the shared cache even if the capability refresh fails', async () => {
  const context = hierarchyContext();
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockResolvedValueOnce(context)
    .mockResolvedValueOnce(context)
    .mockRejectedValueOnce(new Error('network'));
  const ids = context.roles.map((role) => role.id).reverse();
  const data = ids.map((id, index) => ({
    ...context.roles.find((role) => role.id === id)!,
    position: 4 - index,
  }));
  vi.spyOn(serversApi, 'reorderRoles').mockResolvedValue({ data });
  const { result } = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(result.current.context).not.toBeNull());
  await act(async () => {
    await expect(
      result.current.reorderRoles(ids, roleManagementRevision(context)),
    ).resolves.toEqual({ data });
  });
  expect(result.current.roles.map((role) => role.id)).toEqual(ids);
  expect(result.current.error).not.toBeNull();
  expect(get).toHaveBeenCalledTimes(3);
});
