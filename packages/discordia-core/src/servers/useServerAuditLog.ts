import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import type { AuditLogEntry, AuditLogFilters } from '../types/auditLog';

const labels: Record<string, string> = {
  SERVER_BANNED: 'Baneo de servidor',
  SERVER_UNBANNED: 'Baneo levantado',
  SERVER_KICKED: 'Expulsión de servidor',
  TIMEOUT_APPLIED: 'Aislamiento aplicado',
  TIMEOUT_REMOVED: 'Aislamiento levantado',
};

export const auditActionLabel = (action: string) => labels[action] ?? action;

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'No tenés permiso para consultar el registro de auditoría.';
    if (error.status === 404) return 'El servidor no existe.';
  }
  return 'No se pudo cargar el registro de auditoría.';
}

export function useServerAuditLog(serverId: string, filters: AuditLogFilters = {}, enabled = true) {
  const { action = '', actorId = '', userId = '', order = 'desc' } = filters;
  const scope = JSON.stringify([serverId, action, actorId, userId, order, enabled]);
  const [state, setState] = useState({
    scope,
    entries: [] as AuditLogEntry[],
    nextCursor: null as string | null,
    isLoading: enabled,
    isLoadingMore: false,
    error: null as string | null,
    accessDenied: false,
  });
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
      if (!enabled) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setState((current) => ({
        ...current,
        error: null,
        isLoading: !cursor,
        isLoadingMore: Boolean(cursor),
      }));
      try {
        const page = await serversApi.listAuditLog(serverId, cursor, controller.signal, {
          action,
          actorId,
          userId,
          order,
        });
        if (controller.signal.aborted) return;
        setState((current) => {
          const previous = cursor && current.scope === scope ? current.entries : [];
          const ids = new Set(previous.map((entry) => entry.id));
          return {
            scope,
            entries: [...previous, ...page.data.filter((entry) => !ids.has(entry.id))],
            nextCursor: page.nextCursor,
            isLoading: false,
            isLoadingMore: false,
            error: null,
            accessDenied: false,
          };
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        // Revoked permissions must also remove records already visible on screen.
        const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
        setState((current) => ({
          scope,
          entries: denied || current.scope !== scope ? [] : current.entries,
          nextCursor: denied || current.scope !== scope ? null : current.nextCursor,
          isLoading: false,
          isLoadingMore: false,
          error: errorMessage(error),
          accessDenied: error instanceof ApiError && [401, 403].includes(error.status),
        }));
      } finally {
        if (pending.current === controller) pending.current = null;
      }
    },
    [serverId, action, actorId, userId, order, scope, enabled],
  );

  useEffect(() => {
    if (enabled) void load();
    return () => pending.current?.abort();
  }, [load, enabled]);

  const current = enabled && state.scope === scope;
  return {
    entries: current ? state.entries : [],
    error: current ? state.error : null,
    isLoading: enabled && (!current || state.isLoading),
    isLoadingMore: current && state.isLoadingMore,
    hasMore: current && state.nextCursor !== null,
    accessDenied: current && state.accessDenied,
    reload: () => load(),
    loadMore: () => {
      if (!current || !state.nextCursor || pending.current) return Promise.resolve();
      return load(state.nextCursor);
    },
  };
}
