import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { ChannelPermissionsSnapshot, ChannelType } from '../types/server';
import { serverCacheKey, serverCacheScope } from './serverCacheScope';
import { channelPermissionChanges, channelPermissionsValidation } from './channelPermissionDrafts';
import type { ChannelPermissionDraft, ChannelPermissionDrafts } from './channelPermissionDrafts';
import { subscribeRoleChanges } from './roleChanges';

const conflictMessage =
  'Otro administrador modificó los permisos de este canal. Tus cambios no se guardaron';
const errorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.status === 403)
      return 'Ya no tenés autorización para administrar los permisos de este canal. Tu borrador se conserva.';
    if (error.status === 404)
      return 'El canal o uno de los roles ya no está disponible. Tu borrador se conserva.';
    if (error.status === 409)
      return error.body?.code === 'CHANNEL_PERMISSIONS_VERSION_CONFLICT'
        ? conflictMessage
        : 'No pudimos confirmar los cambios por un conflicto. Revisá el estado actualizado antes de reintentar.';
    if (error.status === 400)
      return 'La configuración no es válida. Revisá los cambios antes de guardar.';
    if (error.status === 413)
      return 'El guardado supera el tamaño permitido. Tu borrador se conserva.';
  }
  return getUserErrorMessage(error, 'No pudimos completar la operación. Tu borrador se conserva.');
};

interface State {
  key: string;
  snapshot: ChannelPermissionsSnapshot | null;
  remote: ChannelPermissionsSnapshot | null;
  drafts: ChannelPermissionDrafts;
  loading: boolean;
  saving: boolean;
  error: string | null;
  conflict: boolean;
  denied: boolean;
}
const initial = (key: string): State => ({
  key,
  snapshot: null,
  remote: null,
  drafts: {},
  loading: false,
  saving: false,
  error: null,
  conflict: false,
  denied: false,
});

/** One modal-scoped source for simple/advanced views; never stores channel overrides in the server-defaults cache. */
export function useChannelPermissions(
  serverId: string,
  channelId: string,
  channelType: ChannelType,
  enabled: boolean,
) {
  const key = `${serverCacheKey(serverId)}:${channelId}`;
  const account = serverCacheScope();
  const [stored, setState] = useState<State>(() => initial(key));
  const state = stored.key === key ? stored : initial(key);
  const latest = useRef(state);
  latest.current = state;
  const active = useRef('');
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const cancelPending = useCallback(() => {
    generation.current++;
    pending.current?.abort();
  }, []);
  const current = useCallback(
    (version: number) =>
      active.current === key && generation.current === version && serverCacheScope() === account,
    [key, account],
  );
  const validateSnapshot = useCallback(
    (result: ChannelPermissionsSnapshot) => {
      if (
        result.channelId !== channelId ||
        result.channelType !== channelType ||
        !Number.isInteger(result.version) ||
        result.version < 0 ||
        new Set(result.data.map((r) => r.roleId)).size !== result.data.length ||
        result.data.some((r) => r.channelId !== channelId)
      )
        throw new Error('unexpected channel permissions response');
      return {
        ...result,
        data: [...result.data].sort(
          (a, b) => b.position - a.position || a.roleId.localeCompare(b.roleId),
        ),
      };
    },
    [channelId, channelType],
  );

  const load = useCallback(
    async (replace = false, invalidated = false) => {
      if (!enabled || lock.current || active.current !== key) return;
      if (latest.current.conflict && !replace && !invalidated) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const version = ++generation.current;
      setState((s) => ({ ...s, loading: true }));
      try {
        const result = validateSnapshot(
          await serversApi.getChannelPermissions(serverId, channelId, controller.signal),
        );
        if (!current(version) || controller.signal.aborted) return;
        setState((s) => {
          if (
            replace ||
            !s.snapshot ||
            channelPermissionChanges(s.snapshot, s.drafts).length === 0
          ) {
            return { ...initial(key), snapshot: result };
          }
          // Refresh role availability/order internally, never rebase local decisions
          // or expose a second snapshot for a comparison editor.
          const conflict = s.conflict || s.snapshot.version !== result.version;
          return {
            ...s,
            remote: result,
            loading: false,
            denied: false,
            conflict,
            error: conflict ? conflictMessage : s.error,
          };
        });
      } catch (error) {
        if (current(version) && !controller.signal.aborted)
          setState((s) => ({
            ...s,
            loading: false,
            error: errorMessage(error),
            denied: error instanceof ApiError && [401, 403, 404].includes(error.status),
          }));
      }
    },
    [enabled, key, serverId, channelId, validateSnapshot, current],
  );

  useEffect(() => {
    active.current = key;
    lock.current = false;
    setState((s) => (s.key === key ? { ...s, saving: false, loading: false } : initial(key)));
    if (enabled) void load();
    return () => {
      active.current = '';
      cancelPending();
    };
  }, [key, enabled, load, cancelPending]);

  useEffect(
    () =>
      subscribeRoleChanges(serverId, (change) => {
        if (change.type !== 'deleted' || !enabled) return;
        // A late GET/batch response must not restore the deleted role. Existing drafts
        // remain intact; load records a remote snapshot and validation detects missing roles.
        cancelPending();
        lock.current = false;
        setState((s) => ({ ...s, saving: false, loading: false }));
        void load(false, true);
      }),
    [serverId, account, enabled, cancelPending, load],
  );

  const setDraft = (roleId: string, draft: ChannelPermissionDraft) => {
    if (!enabled || lock.current || state.loading || state.denied || !state.snapshot) return;
    setState((s) => {
      if (!s.snapshot) return s;
      const drafts = { ...s.drafts, [roleId]: draft };
      if (channelPermissionChanges(s.snapshot, { [roleId]: draft }).length === 0)
        delete drafts[roleId];
      return { ...s, drafts };
    });
  };
  const cancel = () => {
    if (lock.current) return;
    setState((s) => ({
      ...s,
      drafts: {},
      remote: null,
      error: s.conflict ? conflictMessage : null,
    }));
  };
  const save = async (): Promise<boolean> => {
    const s = latest.current;
    if (!enabled || lock.current || s.loading || s.saving || s.denied || s.conflict || !s.snapshot)
      return false;
    const changes = channelPermissionChanges(s.snapshot, s.drafts);
    const validation = channelPermissionsValidation(s.snapshot, s.drafts, s.remote);
    if (validation || changes.length === 0) return false;
    lock.current = true;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const version = ++generation.current;
    setState((previous) => ({ ...previous, saving: true, error: null }));
    try {
      const result = validateSnapshot(
        await serversApi.batchChannelPermissions(
          serverId,
          channelId,
          { expectedVersion: s.snapshot.version, changes },
          controller.signal,
        ),
      );
      if (!current(version) || controller.signal.aborted) return false;
      setState({ ...initial(key), snapshot: result });
      return true;
    } catch (error) {
      if (current(version) && !controller.signal.aborted)
        setState((previous) => ({
          ...previous,
          saving: false,
          error: errorMessage(error),
          conflict:
            error instanceof ApiError &&
            error.status === 409 &&
            error.body?.code === 'CHANNEL_PERMISSIONS_VERSION_CONFLICT',
          denied: error instanceof ApiError && [401, 403, 404].includes(error.status),
        }));
      return false;
    } finally {
      if (current(version)) lock.current = false;
    }
  };

  return {
    key: state.key,
    snapshot: state.snapshot,
    drafts: state.drafts,
    loading: state.loading,
    saving: state.saving,
    error: state.error,
    conflict: state.conflict,
    denied: state.denied,
    enabled,
    roles: state.remote?.data ?? state.snapshot?.data ?? [],
    dirty:
      state.snapshot !== null && channelPermissionChanges(state.snapshot, state.drafts).length > 0,
    validation: state.snapshot
      ? channelPermissionsValidation(state.snapshot, state.drafts, state.remote)
      : null,
    setDraft,
    cancel,
    save,
    refresh: load,
  };
}
