import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { RoleManagementContext, ServerRole } from '../types/server';
import { serverCacheKey, serverCacheScope } from './serverCacheScope';
import { setServerRolesCache, upsertServerRoleCache, useServerRoles } from './useServerRoles';
import { refreshServerPermissions } from './useServerPermissions';
import { isRoleOrderAllowed, roleManagementRevision } from './roleOrder';

export function getRoleManagementErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 400)
      return 'La configuración no es válida. Revisá los datos e intentá de nuevo.';
    if (error.status === 403)
      return 'No podés hacer este cambio. El rol está protegido o tus permisos cambiaron.';
    if (error.status === 404) return 'El servidor o el rol ya no está disponible.';
    if (error.status === 409)
      return 'La configuración cambió. Actualizá los roles antes de reintentar.';
  }
  return getUserErrorMessage(error, fallback);
}

/** Capabilities are ephemeral, private snapshots. Role DATA feeds the existing mention cache. */
export function useRoleManagement(serverId: string) {
  const key = serverCacheKey(serverId);
  const account = serverCacheScope();
  const { roles } = useServerRoles(serverId, false);
  const [state, setState] = useState<{
    key: string;
    context: RoleManagementContext | null;
    isLoading: boolean;
    error: string | null;
  }>({ key, context: null, isLoading: true, error: null });
  const pending = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const activeKey = useRef(key);
  const orderWrite = useRef<AbortController | null>(null);
  const cancelPending = useCallback(() => {
    pending.current?.abort();
    generation.current++;
  }, []);

  const reload = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const version = ++generation.current;
    setState((previous) => ({
      key,
      context: previous.key === key ? previous.context : null,
      isLoading: true,
      error: null,
    }));
    try {
      const context = await serversApi.getRoleManagementContext(serverId, controller.signal);
      if (
        controller.signal.aborted ||
        generation.current !== version ||
        serverCacheScope() !== account
      )
        return null;
      if (context.serverId !== serverId || context.roles.some((role) => role.serverId !== serverId))
        throw new Error('unexpected server in management context');
      setServerRolesCache(
        serverId,
        context.roles.map((role) => ({
          id: role.id,
          serverId: role.serverId,
          name: role.name,
          position: role.position,
          permissions: role.permissions,
          createdAt: role.createdAt,
          updatedAt: role.updatedAt,
        })),
      );
      setState({ key, context, isLoading: false, error: null });
      return context;
    } catch (error) {
      if (
        !controller.signal.aborted &&
        generation.current === version &&
        serverCacheScope() === account
      ) {
        setState((previous) => ({
          key,
          context: previous.key === key ? previous.context : null,
          isLoading: false,
          error: getRoleManagementErrorMessage(
            error,
            'No pudimos cargar la administración de roles.',
          ),
        }));
      }
      return null;
    }
  }, [serverId, key, account]);

  useEffect(() => {
    activeKey.current = key;
    void reload();
    return () => {
      cancelPending();
      orderWrite.current?.abort();
      orderWrite.current = null;
      activeKey.current = '';
    };
  }, [reload, key, cancelPending]);

  const mutate = useCallback(
    async (operation: () => Promise<ServerRole>) => {
      try {
        const role = await operation();
        if (role.serverId !== serverId) throw new Error('unexpected server in role response');
        if (serverCacheScope() === account) {
          upsertServerRoleCache(serverId, role);
          void refreshServerPermissions(serverId);
        }
        // A committed write remains successful even if refreshing capabilities fails.
        if (activeKey.current === key && serverCacheScope() === account) await reload();
        return role;
      } catch (error) {
        if (
          error instanceof ApiError &&
          [403, 404, 409].includes(error.status) &&
          activeKey.current === key &&
          serverCacheScope() === account
        ) {
          void refreshServerPermissions(serverId);
          await reload();
        }
        throw error;
      }
    },
    [serverId, account, key, reload],
  );

  const createRole = useCallback(
    (name: string) => mutate(() => serversApi.createRole(serverId, name)),
    [mutate, serverId],
  );
  const updatePermissions = useCallback(
    (roleId: string, permissions: string[]) =>
      mutate(() => serversApi.updateRolePermissions(serverId, roleId, permissions)),
    [mutate, serverId],
  );
  const reorderRoles = useCallback(
    async (roleIds: string[], expectedRevision: string) => {
      if (orderWrite.current || activeKey.current !== key)
        throw new Error('role reordering unavailable');
      const controller = new AbortController();
      orderWrite.current = controller;
      const isCurrent = () =>
        !controller.signal.aborted && activeKey.current === key && serverCacheScope() === account;
      try {
        // Detect additions, reorders, permission and capability changes before sending a full-set PUT.
        const fresh = await reload();
        if (!fresh || !isCurrent()) throw new Error('could not refresh role order');
        if (roleManagementRevision(fresh) !== expectedRevision)
          throw new ApiError('role context changed; reload before saving', 409, null);
        if (!isRoleOrderAllowed(fresh, roleIds))
          throw new ApiError('invalid role order', 400, null);
        const result = await serversApi.reorderRoles(serverId, roleIds, controller.signal);
        if (!isCurrent()) return result;
        if (
          result.data.length !== roleIds.length ||
          result.data.some(
            (role, index) => role.serverId !== serverId || role.id !== roleIds[index],
          )
        )
          throw new Error('unexpected role order response');
        setServerRolesCache(serverId, result.data);
        void refreshServerPermissions(serverId);
        await reload();
        return result;
      } catch (error) {
        if (isCurrent() && error instanceof ApiError && [400, 403, 404, 409].includes(error.status))
          await reload();
        throw error;
      } finally {
        if (orderWrite.current === controller) orderWrite.current = null;
      }
    },
    [key, account, serverId, reload],
  );
  const current = state.key === key ? state : { context: null, isLoading: true, error: null };
  return {
    context: current.context,
    isLoading: current.isLoading,
    error: current.error,
    roles: roles.filter((role) => role.serverId === serverId),
    reload,
    createRole,
    updatePermissions,
    reorderRoles,
  };
}
