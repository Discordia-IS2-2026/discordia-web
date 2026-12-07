import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiError,
  getUserErrorMessage,
  isServerSuspendedError,
  serversApi,
  subscribeChannelAccessChanges,
  useServerOrderRealtime,
} from '@discordia/core';
import type { Category, Channel } from '@discordia/core';

const NO_DENIED_CHANNELS: string[] = [];

interface UseServerChannelsOptions {
  serverId: string | undefined;
  userId: string | undefined;
  sessionKey?: string | null;
  /** Servers respondió que el servidor está suspendido. */
  onSuspended: (serverId: string) => void;
  /** Servers negó el acceso al servidor (403/404): ya no es miembro. */
  onAccessLost: () => void;
  /** Un canal dejó de ser visible mientras se usaba. */
  onChannelDenied: () => void;
}

/**
 * Canales y categorías del servidor abierto. Coalesce lecturas concurrentes,
 * descarta respuestas de otro servidor o usuario, refresca al volver a la
 * pestaña, ante cambios de orden de otros miembros y cuando cambia el acceso
 * a canales.
 */
export function useServerChannels({
  serverId,
  userId,
  sessionKey,
  onSuspended,
  onAccessLost,
  onChannelDenied,
}: UseServerChannelsOptions) {
  // A new login of the same user must not inherit an earlier session's snapshot.
  const identity = useRef({ userId, sessionKey, generation: 0 });
  if (identity.current.userId !== userId || identity.current.sessionKey !== sessionKey) {
    identity.current = { userId, sessionKey, generation: identity.current.generation + 1 };
  }
  const sessionGeneration = identity.current.generation;
  const callbacks = useRef({ onSuspended, onAccessLost, onChannelDenied });
  callbacks.current = { onSuspended, onAccessLost, onChannelDenied };

  const orderRefresh = useRef<() => void>(() => {});
  const [channels, setChannels] = useState<Channel[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const snapshotScope = useRef<string | null>(null);
  const acceptedRevision = useRef(0);
  const requestSequence = useRef(0);
  const listRequest = useRef<{
    scope: string;
    controller: AbortController;
    promise: Promise<boolean>;
  } | null>(null);
  const refreshCurrent = useRef<(force?: boolean) => Promise<boolean>>(async () => false);
  const [deniedChannels, setDeniedChannels] = useState<Record<string, string[]>>({});
  const accessScope = `${userId ?? 'anonymous'}:${sessionGeneration}:${serverId ?? ''}`;
  const activeScope = useRef(accessScope);
  activeScope.current = accessScope;
  const hasSnapshot = scope === accessScope;
  const deniedChannelIds = deniedChannels[accessScope] ?? NO_DENIED_CHANNELS;
  const visibleChannels = channels.filter(
    (channel) =>
      hasSnapshot && channel.serverId === serverId && !deniedChannelIds.includes(channel.id),
  );

  const onChannelAccessDenied = useCallback(
    (deniedServerId: string, deniedChannelId: string) => {
      const key = `${userId ?? 'anonymous'}:${sessionGeneration}:${deniedServerId}`;
      if (activeScope.current !== key) return;
      setDeniedChannels((current) => ({
        ...current,
        [key]: [...new Set([...(current[key] ?? []), deniedChannelId])],
      }));
      callbacks.current.onChannelDenied();
      void refreshCurrent.current(true);
    },
    [userId, sessionGeneration],
  );

  useServerOrderRealtime(serverId, () => orderRefresh.current());

  const load = useCallback(
    (selectedServerId: string, signal?: AbortSignal, force = false): Promise<boolean> => {
      const requestScope = `${userId ?? 'anonymous'}:${sessionGeneration}:${selectedServerId}`;
      if (signal?.aborted || activeScope.current !== requestScope) return Promise.resolve(false);
      if (
        !force &&
        listRequest.current?.scope === requestScope &&
        !listRequest.current.controller.signal.aborted
      )
        return listRequest.current.promise;
      listRequest.current?.controller.abort();
      const controller = new AbortController();
      const requestRevision = ++requestSequence.current;
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const current = () =>
        !controller.signal.aborted &&
        activeScope.current === requestScope &&
        requestSequence.current === requestRevision;
      // Callers awaiting a coalesced read follow its replacement, rather than
      // reporting a spurious network error after a newer snapshot succeeded.
      const replacementResult = (): boolean | Promise<boolean> => {
        if (activeScope.current !== requestScope) return false;
        const replacement = listRequest.current;
        if (replacement?.scope === requestScope && replacement.controller !== controller)
          return replacement.promise;
        return snapshotScope.current === requestScope && acceptedRevision.current > requestRevision;
      };
      setIsLoading(snapshotScope.current !== requestScope);
      setIsRefreshing(true);
      if (snapshotScope.current !== requestScope) setError(null);
      const promise = (async () => {
        try {
          const [loadedChannels, loadedCategories] = await Promise.all([
            serversApi.listChannels(selectedServerId, controller.signal),
            serversApi.listCategories(selectedServerId, controller.signal),
          ]);
          if (!current()) return replacementResult();
          setChannels(loadedChannels);
          setCategories(loadedCategories);
          snapshotScope.current = requestScope;
          acceptedRevision.current = requestRevision;
          setScope(requestScope);
          setRevision(requestRevision);
          setError(null);
          setDeniedChannels((previous) => ({ ...previous, [requestScope]: [] }));
          return true;
        } catch (caught) {
          if (!current()) return replacementResult();
          if (isServerSuspendedError(caught)) {
            callbacks.current.onSuspended(selectedServerId);
            return false;
          }
          if (caught instanceof ApiError && [403, 404].includes(caught.status)) {
            // An explicit server access denial is not a transient network failure.
            snapshotScope.current = null;
            setScope(null);
            setChannels([]);
            setCategories([]);
            callbacks.current.onAccessLost();
          }
          setError(
            getUserErrorMessage(caught, 'No se pudieron cargar los canales y las categorías.'),
          );
          return false;
        } finally {
          signal?.removeEventListener('abort', abort);
          if (current()) {
            setIsLoading(false);
            setIsRefreshing(false);
            listRequest.current = null;
          }
        }
      })();
      listRequest.current = { scope: requestScope, controller, promise };
      return promise;
    },
    [userId, sessionGeneration],
  );
  refreshCurrent.current = (force = false) =>
    serverId ? load(serverId, undefined, force) : Promise.resolve(false);

  const clear = useCallback(() => {
    setChannels([]);
    setCategories([]);
  }, []);

  useEffect(() => {
    if (!serverId) {
      snapshotScope.current = null;
      setScope(null);
      setChannels([]);
      setCategories([]);
      setError(null);
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    const controller = new AbortController();
    void load(serverId, controller.signal);
    return () => controller.abort();
  }, [load, serverId]);

  // Observe order changes made by another member, including Mobile clients.
  // Keep the existing list visible and abort requests when switching servers.
  useEffect(() => {
    if (!serverId) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void load(serverId);
    };
    orderRefresh.current = refresh;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (listRequest.current?.scope === accessScope) listRequest.current.controller.abort();
      orderRefresh.current = () => {};
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, serverId, accessScope]);

  useEffect(() => {
    if (!serverId || !userId) return;
    return subscribeChannelAccessChanges(serverId, userId, () => {
      void load(serverId, undefined, true);
    });
  }, [serverId, userId, load]);

  return {
    /** Todos los canales del último snapshot (incluye los de otro servidor durante la transición). */
    allChannels: channels,
    /** Canales visibles del servidor abierto. */
    channels: visibleChannels,
    categories: hasSnapshot ? categories : [],
    rawCategories: categories,
    setChannels,
    setCategories,
    clear,
    isLoading,
    isRefreshing,
    error,
    hasSnapshot,
    revision,
    deniedChannelIds,
    onChannelAccessDenied,
    load,
    refresh: (force = false) => refreshCurrent.current(force),
  };
}
