import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearServerPermissionsCache, serversApi, useMemberRoles } from '@discordia/core';
import { memberRoleContext } from '../test/memberRoleFixtures';

beforeEach(() => {
  clearServerPermissionsCache();
  vi.spyOn(serversApi, 'getMemberRoles').mockImplementation(async (serverId, membershipId) =>
    memberRoleContext(serverId, membershipId),
  );
  vi.spyOn(serversApi, 'assignMemberRole').mockResolvedValue(undefined);
  vi.spyOn(serversApi, 'removeMemberRole').mockResolvedValue(undefined);
  vi.spyOn(serversApi, 'getDefaultPermissions').mockResolvedValue({
    serverId: 'server',
    permissions: [],
    canManage: false,
    actorPermissions: [],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('aborts stale reads on recipient/server/actor changes and never exposes another recipient context', async () => {
  let resolve!: (value: ReturnType<typeof memberRoleContext>) => void;
  vi.mocked(serversApi.getMemberRoles).mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const { result, rerender } = renderHook(
    ({ server, member, actor }) => useMemberRoles(server, member, actor),
    { initialProps: { server: 'server', member: 'membership', actor: 'actor' } },
  );
  const signal = vi.mocked(serversApi.getMemberRoles).mock.calls[0]![2]!;
  rerender({ server: 'other', member: 'other-member', actor: 'other-actor' });
  expect(signal.aborted).toBe(true);
  expect(result.current.context).toBeNull();
  await waitFor(() => expect(result.current.context?.membershipId).toBe('other-member'));
  await act(async () => resolve(memberRoleContext()));
  expect(result.current.context?.serverId).toBe('other');
  expect(result.current.context?.membershipId).toBe('other-member');
  rerender({ server: 'other', member: 'third-member', actor: 'other-actor' });
  expect(result.current.context).toBeNull();
  await waitFor(() => expect(result.current.context?.membershipId).toBe('third-member'));
  rerender({ server: 'other', member: 'third-member', actor: 'changed-actor' });
  expect(result.current.context).toBeNull();
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(4);
});

it('closing aborts the read and reopening fetches a fresh snapshot', async () => {
  vi.mocked(serversApi.getMemberRoles).mockReturnValueOnce(new Promise(() => {}));
  const view = renderHook(() => useMemberRoles('server', 'membership', 'actor'));
  const signal = vi.mocked(serversApi.getMemberRoles).mock.calls[0]![2]!;
  view.unmount();
  expect(signal.aborted).toBe(true);
  const reopened = renderHook(() => useMemberRoles('server', 'membership', 'actor'));
  await waitFor(() => expect(reopened.result.current.context).not.toBeNull());
  expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(2);
});

it('rejects mismatched responses and does not permit a mutation from them', async () => {
  vi.mocked(serversApi.getMemberRoles).mockResolvedValueOnce(
    memberRoleContext('foreign', 'membership'),
  );
  const { result } = renderHook(() => useMemberRoles('server', 'membership', 'actor'));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  expect(result.current.context).toBeNull();
  await act(async () => {
    await result.current.mutate('assign', 'available');
  });
  expect(serversApi.assignMemberRole).not.toHaveBeenCalled();
});

it('ignores an obsolete mutation completion after changing recipients, without refreshing the wrong caches', async () => {
  let finish!: () => void;
  vi.mocked(serversApi.assignMemberRole).mockReturnValueOnce(
    new Promise<void>((done) => {
      finish = done;
    }),
  );
  const { result, rerender } = renderHook(
    ({ member }) => useMemberRoles('server', member, 'actor'),
    { initialProps: { member: 'membership' } },
  );
  await waitFor(() => expect(result.current.context).not.toBeNull());
  let mutation!: Promise<void>;
  act(() => {
    mutation = result.current.mutate('assign', 'available');
  });
  const signal = vi.mocked(serversApi.assignMemberRole).mock.calls[0]![3]!;
  rerender({ member: 'other-member' });
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(result.current.context?.membershipId).toBe('other-member'));
  await act(async () => {
    finish();
    await mutation;
  });
  expect(result.current.notice).toBeNull();
  expect(result.current.busy).toBe(false);
  expect(serversApi.getDefaultPermissions).not.toHaveBeenCalled();
  expect(serversApi.getMemberRoles).toHaveBeenCalledTimes(2);
});

it('a committed mutation remains successful if its refresh fails, with stale capabilities removed', async () => {
  vi.mocked(serversApi.getMemberRoles)
    .mockResolvedValueOnce(memberRoleContext())
    .mockRejectedValueOnce(new Error('network'));
  const { result } = renderHook(() => useMemberRoles('server', 'membership', 'actor'));
  await waitFor(() => expect(result.current.context).not.toBeNull());
  await act(async () => {
    await result.current.mutate('assign', 'available');
  });
  expect(result.current.notice).toBe('Rol asignado.');
  expect(result.current.mutationError).toBeNull();
  expect(result.current.error).toBe('No pudimos cargar los roles del miembro.');
  expect(result.current.context).toBeNull();
  await act(async () => {
    await result.current.mutate('assign', 'available');
  });
  expect(serversApi.assignMemberRole).toHaveBeenCalledTimes(1);
});
