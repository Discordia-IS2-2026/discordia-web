import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import type { MemberRolesContext } from '../types/server';
import { serverCacheScope } from './serverCacheScope';
import { refreshServerPermissions } from './useServerPermissions';
import { getRoleManagementErrorMessage } from './useRoleManagement';
import { notifyRoleChange, subscribeRoleChanges } from './roleChanges';

/** Private recipient-specific snapshots, loaded only while the member menu is mounted. */
export function useMemberRoles(serverId: string, membershipId: string, actorId: string) {
  const account = serverCacheScope();
  const key = `${account}:${actorId}:${serverId}:${membershipId}`;
  const [state, setState] = useState<{
    key: string;
    context: MemberRolesContext | null;
    loading: boolean;
    error: string | null;
  }>({ key, context: null, loading: true, error: null });
  const [mutation, setMutation] = useState<{
    key: string;
    busy: boolean;
    error: string | null;
    notice: string | null;
  }>({ key, busy: false, error: null, notice: null });
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const active = useRef('');
  const locked = useRef(false);
  const current = useCallback(
    () => active.current === key && serverCacheScope() === account,
    [key, account],
  );

  const reload = useCallback(async () => {
    if (!current()) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setState({ key, context: null, loading: true, error: null });
    try {
      const context = await serversApi.getMemberRoles(serverId, membershipId, controller.signal);
      if (controller.signal.aborted || !current()) return;
      if (context.serverId !== serverId || context.membershipId !== membershipId)
        throw new Error('unexpected recipient in member roles context');
      setState({ key, context, loading: false, error: null });
    } catch (error) {
      if (!controller.signal.aborted && current())
        setState({
          key,
          context: null,
          loading: false,
          error: getRoleManagementErrorMessage(error, 'No pudimos cargar los roles del miembro.'),
        });
    }
  }, [key, serverId, membershipId, current]);

  useEffect(() => {
    active.current = key;
    locked.current = false;
    void reload();
    return () => {
      active.current = '';
      read.current?.abort();
      write.current?.abort();
    };
  }, [key, reload]);

  const mutate = async (action: 'assign' | 'remove', roleId: string) => {
    if (locked.current || !current() || state.key !== key || state.loading || state.error) return;
    const role = state.context?.roles.find((item) => item.roleId === roleId);
    if (!role || !(action === 'assign' ? role.canAssign : role.canRemove)) return;
    locked.current = true;
    const controller = new AbortController();
    write.current = controller;
    setMutation({ key, busy: true, error: null, notice: null });
    try {
      if (action === 'assign')
        await serversApi.assignMemberRole(serverId, membershipId, roleId, controller.signal);
      else await serversApi.removeMemberRole(serverId, membershipId, roleId, controller.signal);
      if (!current() || controller.signal.aborted) return;
      // Assignments do not change the role definitions cached for mentions or the member list.
      // Refresh the recipient snapshot and the existing current-actor permissions cache.
      void refreshServerPermissions(serverId);
      notifyRoleChange(serverId, { type: 'assignments', roleId });
      setMutation({
        key,
        busy: true,
        error: null,
        notice: action === 'assign' ? 'Rol asignado.' : 'Rol quitado.',
      });
      await reload();
    } catch (error) {
      if (!current() || controller.signal.aborted) return;
      setMutation({
        key,
        busy: true,
        error: getRoleManagementErrorMessage(error, 'No pudimos cambiar el rol. Intentá de nuevo.'),
        notice: null,
      });
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) await reload();
    } finally {
      if (current() && !controller.signal.aborted) {
        locked.current = false;
        setMutation((previous) => ({ ...previous, busy: false }));
      }
    }
  };

  useEffect(
    () =>
      subscribeRoleChanges(serverId, (change) => {
        if (change.type === 'deleted') void reload();
      }),
    [serverId, account, reload],
  );

  return {
    ...(state.key === key ? state : { context: null, loading: true, error: null }),
    ...(mutation.key === key
      ? { busy: mutation.busy, mutationError: mutation.error, notice: mutation.notice }
      : { busy: false, mutationError: null, notice: null }),
    reload,
    mutate,
  };
}
