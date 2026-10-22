import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ApiError,
  AuthContext,
  clearServerRolesCache,
  clearServerPermissionsCache,
  removeStoredSession,
  storeSession,
  serversApi,
  useRoleManagement,
  useServerRoles,
  useServerPermissions,
} from '@discordia/core';
import { deferred, managementContext, serverRole } from '../test/roleFixtures';

beforeEach(() => {
  clearServerRolesCache();
  clearServerPermissionsCache();
  removeStoredSession();
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server-a',
    permissions: [],
    canManage: false,
    actorPermissions: [],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('publishes management data into the existing mention cache without a duplicate list request', async () => {
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockResolvedValue(managementContext());
  const list = vi.spyOn(serversApi, 'listRoles');
  const management = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(management.result.current.context).not.toBeNull());
  const mentions = renderHook(() => useServerRoles('server-a'));
  expect(mentions.result.current.roles.map((role) => role.id)).toEqual([
    'Gestores',
    'Privilegiado',
    'members',
  ]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(list).not.toHaveBeenCalled();
});

it('stale mention reads cannot overwrite a newer management response', async () => {
  const old = deferred<{ data: ReturnType<typeof serverRole>[] }>();
  vi.spyOn(serversApi, 'listRoles').mockReturnValue(old.promise);
  const mentions = renderHook(() => useServerRoles('server-a'));
  vi.spyOn(serversApi, 'getRoleManagementContext').mockResolvedValue(managementContext());
  const management = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(management.result.current.context).not.toBeNull());
  await act(async () => old.resolve({ data: [serverRole('obsolete')] }));
  expect(mentions.result.current.roles.some((role) => role.id === 'obsolete')).toBe(false);
});

it('server changes abort old context requests and reject cross-server responses', async () => {
  const old = deferred<ReturnType<typeof managementContext>>();
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(managementContext('server-b'));
  const hook = renderHook(({ id }) => useRoleManagement(id), { initialProps: { id: 'server-a' } });
  hook.rerender({ id: 'server-b' });
  expect(get.mock.calls[0][1]?.aborted).toBe(true);
  await waitFor(() => expect(hook.result.current.context?.serverId).toBe('server-b'));
  await act(async () => old.resolve(managementContext('server-a')));
  expect(hook.result.current.roles.every((role) => role.serverId === 'server-b')).toBe(true);
  get.mockResolvedValueOnce(managementContext('wrong-server'));
  await act(async () => {
    await hook.result.current.reload();
  });
  expect(hook.result.current.error).toBeTruthy();
  expect(hook.result.current.context?.serverId).toBe('server-b');
});

it('successful edits refresh mention roles and actor permissions, discarding older permission reads', async () => {
  const old = deferred<Awaited<ReturnType<typeof serversApi.getDefaultPermissions>>>();
  vi.mocked(serversApi.getDefaultPermissions)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValue({
      serverId: 'server-a',
      permissions: [],
      canManage: false,
      actorPermissions: ['MENTION_EVERYONE'],
    });
  const actor = {
    id: 'actor',
    name: 'Actor',
    email: 'actor@discordia.test',
    role: 'user' as const,
    created_at: '',
  };
  storeSession({ user: actor, access_token: 'access', refresh_token: 'refresh', expires_in: 3600 });
  const permissions = renderHook(() => useServerPermissions('server-a'), {
    wrapper: ({ children }) => (
      <AuthContext.Provider
        value={{
          user: actor,
          accessToken: 'access',
          isAuthenticated: true,
          login: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        {children}
      </AuthContext.Provider>
    ),
  });
  const context = managementContext();
  vi.spyOn(serversApi, 'getRoleManagementContext').mockImplementation(async () => context);
  const update = vi
    .spyOn(serversApi, 'updateRolePermissions')
    .mockImplementation(async (_sid, id, values) => {
      const role = context.roles.find((item) => item.id === id)!;
      role.permissions = values;
      return role;
    });
  const hook = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  const mentions = renderHook(() => useServerRoles('server-a'));
  await act(async () => {
    await hook.result.current.updatePermissions('members', [
      'MANAGE_ROLES',
      'VIEW_CHANNEL',
      'MENTION_EVERYONE',
    ]);
  });
  expect(update).toHaveBeenCalledWith('server-a', 'members', [
    'MANAGE_ROLES',
    'VIEW_CHANNEL',
    'MENTION_EVERYONE',
  ]);
  expect(
    mentions.result.current.roles.find((role) => role.id === 'members')!.permissions,
  ).toContain('MENTION_EVERYONE');
  await act(async () =>
    old.resolve({ serverId: 'server-a', permissions: [], canManage: false, actorPermissions: [] }),
  );
  await waitFor(() =>
    expect(permissions.result.current.permissions?.actorPermissions).toContain('MENTION_EVERYONE'),
  );
});

it('a committed creation is not reported as failed when the context refresh fails', async () => {
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockResolvedValue(managementContext());
  vi.spyOn(serversApi, 'createRole').mockResolvedValue(serverRole('new'));
  const hook = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  get.mockRejectedValueOnce(new Error('network unavailable'));
  await act(async () => {
    expect((await hook.result.current.createRole('New')).id).toBe('new');
  });
  expect(hook.result.current.roles.some((role) => role.id === 'new')).toBe(true);
  expect(hook.result.current.error).toBeTruthy();
});

it('403 refreshes capabilities and remains an error, never a successful edit', async () => {
  vi.spyOn(serversApi, 'getRoleManagementContext').mockResolvedValue(managementContext());
  vi.spyOn(serversApi, 'updateRolePermissions').mockRejectedValue(
    new ApiError('private', 403, null),
  );
  const hook = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await act(async () => {
    await expect(hook.result.current.updatePermissions('members', [])).rejects.toMatchObject({
      status: 403,
    });
  });
  expect(serversApi.getRoleManagementContext).toHaveBeenCalledTimes(2);
});

it('an old-server write may finish but cannot select or refresh roles in the new server', async () => {
  const pending = deferred<ReturnType<typeof serverRole>>();
  const get = vi
    .spyOn(serversApi, 'getRoleManagementContext')
    .mockImplementation(async (id) => managementContext(id));
  vi.spyOn(serversApi, 'createRole').mockReturnValue(pending.promise);
  const hook = renderHook(({ id }) => useRoleManagement(id), { initialProps: { id: 'server-a' } });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  let completion!: Promise<ReturnType<typeof serverRole>>;
  act(() => {
    completion = hook.result.current.createRole('Old server role');
  });
  hook.rerender({ id: 'server-b' });
  await waitFor(() => expect(hook.result.current.context?.serverId).toBe('server-b'));
  await act(async () => {
    pending.resolve(serverRole('old-new-role'));
    await completion;
  });
  expect(hook.result.current.roles.every((role) => role.serverId === 'server-b')).toBe(true);
  expect(hook.result.current.roles.some((role) => role.id === 'old-new-role')).toBe(false);
  expect(get.mock.calls.map(([id]) => id)).toEqual(['server-a', 'server-b']);
});

it('mention caches are scoped to the authenticated account as well as the server', async () => {
  vi.spyOn(serversApi, 'getRoleManagementContext').mockResolvedValue(managementContext());
  const manager = renderHook(() => useRoleManagement('server-a'));
  await waitFor(() => expect(manager.result.current.context).not.toBeNull());
  manager.unmount();
  const mentions = renderHook(() => useServerRoles('server-a'));
  expect(mentions.result.current.roles.some((role) => role.id === 'Gestores')).toBe(true);
  const pending = deferred<{ data: ReturnType<typeof serverRole>[] }>();
  vi.spyOn(serversApi, 'listRoles').mockReturnValue(pending.promise);
  storeSession({
    user: {
      id: 'another-account',
      name: 'Otro',
      email: 'other@example.com',
      role: 'user',
      created_at: '',
    },
    access_token: 'other',
    refresh_token: 'other-refresh',
    expires_in: 3600,
  });
  mentions.rerender();
  expect(mentions.result.current.roles).toEqual([]);
  await act(async () => pending.resolve({ data: [serverRole('another-account-role')] }));
  expect(mentions.result.current.roles.map((role) => role.id)).toEqual(['another-account-role']);
});
