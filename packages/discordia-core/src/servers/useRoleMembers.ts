import { useCallback, useEffect, useRef, useState } from 'react';
import { serversApi } from '../api/servers';
import type { ServerMember } from '../types/server';
import { getRoleManagementErrorMessage } from './useRoleManagement';
import { serverCacheKey, serverCacheScope } from './serverCacheScope';
import { subscribeRoleChanges } from './roleChanges';

interface State {
  key: string;
  members: ServerMember[];
  total: number | null;
  nextCursor: string | null;
  loading: boolean;
  error: string | null;
}
const initial = (key: string): State => ({
  key,
  members: [],
  total: null,
  nextCursor: null,
  loading: false,
  error: null,
});

/** Direct assignments, cursor pagination in PostgreSQL. No Users data or DOM dependencies. */
export function useRoleMembers(serverId: string, roleId: string, enabled = true, limit = 50) {
  const key = `${serverCacheKey(serverId)}:${roleId}:${limit}`;
  const account = serverCacheScope();
  const [stored, setState] = useState<State>(() => initial(key));
  const state = stored.key === key ? stored : initial(key);
  const active = useRef('');
  const pending = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const locked = useRef(false);
  const load = useCallback(
    async (cursor?: string) => {
      if (!enabled || active.current !== key || (cursor && locked.current)) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const version = ++generation.current;
      locked.current = true;
      setState((previous) => ({
        ...(previous.key === key && cursor ? previous : initial(key)),
        loading: true,
      }));
      const current = () =>
        active.current === key &&
        !controller.signal.aborted &&
        generation.current === version &&
        serverCacheScope() === account;
      try {
        const result = await serversApi.listRoleMembers(
          serverId,
          roleId,
          cursor,
          controller.signal,
          limit,
        );
        if (!current()) return;
        if (
          !Array.isArray(result.data) ||
          !Number.isInteger(result.total) ||
          result.total < 0 ||
          (result.nextCursor !== null && typeof result.nextCursor !== 'string')
        )
          throw new Error('unexpected role members page');
        setState((previous) => ({
          key,
          members: [
            ...new Map(
              [...(cursor ? previous.members : []), ...result.data].map((member) => [
                member.membershipId,
                member,
              ]),
            ).values(),
          ],
          total: result.total,
          nextCursor: result.nextCursor,
          loading: false,
          error: null,
        }));
      } catch (error) {
        if (current())
          setState((previous) => ({
            ...previous,
            loading: false,
            error: getRoleManagementErrorMessage(
              error,
              'No pudimos cargar los miembros del rol. Intentá de nuevo.',
            ),
          }));
      } finally {
        if (current()) locked.current = false;
      }
    },
    [key, account, serverId, roleId, enabled, limit],
  );
  useEffect(() => {
    active.current = key;
    locked.current = false;
    if (enabled) void load();
    return () => {
      active.current = '';
      pending.current?.abort();
    };
  }, [key, enabled, load]);
  useEffect(
    () =>
      subscribeRoleChanges(serverId, (change) => {
        if (change.roleId !== roleId) return;
        if (change.type === 'assignments') void load();
        else {
          pending.current?.abort();
          generation.current++;
          locked.current = false;
          setState({ ...initial(key), error: 'El rol ya no está disponible.' });
        }
      }),
    [serverId, account, roleId, key, load],
  );
  return {
    ...state,
    reload: () => load(),
    loadMore: () => (state.nextCursor ? load(state.nextCursor) : Promise.resolve()),
  };
}
