import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import type { AuditLogEntry } from '../types/auditLog';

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

export function useServerAuditLog(serverId: string) {
  const [state, setState] = useState({
    serverId,
    entries: [] as AuditLogEntry[],
    nextCursor: null as string | null,
    isLoading: true,
    isLoadingMore: false,
    error: null as string | null,
  });
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (cursor?: string) => {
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
        const page = await serversApi.listAuditLog(serverId, cursor, controller.signal);
        if (controller.signal.aborted) return;
        setState((current) => {
          const previous = cursor && current.serverId === serverId ? current.entries : [];
          const ids = new Set(previous.map((entry) => entry.id));
          return {
            serverId,
            entries: [...previous, ...page.data.filter((entry) => !ids.has(entry.id))],
            nextCursor: page.nextCursor,
            isLoading: false,
            isLoadingMore: false,
            error: null,
          };
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        // Revoked permissions must also remove records already visible on screen.
        const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
        setState((current) => ({
          serverId,
          entries: denied || current.serverId !== serverId ? [] : current.entries,
          nextCursor: denied || current.serverId !== serverId ? null : current.nextCursor,
          isLoading: false,
          isLoadingMore: false,
          error: errorMessage(error),
        }));
      } finally {
        if (pending.current === controller) pending.current = null;
      }
    },
    [serverId],
  );

  useEffect(() => {
    void load();
    return () => pending.current?.abort();
  }, [load]);

  const current = state.serverId === serverId;
  return {
    entries: current ? state.entries : [],
    error: current ? state.error : null,
    isLoading: !current || state.isLoading,
    isLoadingMore: current && state.isLoadingMore,
    hasMore: current && state.nextCursor !== null,
    reload: () => load(),
    loadMore: () => {
      if (!current || !state.nextCursor || pending.current) return Promise.resolve();
      return load(state.nextCursor);
    },
  };
}
