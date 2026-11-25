import { useCallback, useEffect, useRef, useState } from 'react';

import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { ThreadChannel } from '@discordia/core';

/**
 * Hilos del canal abierto. Se cargan al entrar, se actualizan con las altas y
 * ediciones de esta sesión y se recargan en silencio con cada `revision`: servers
 * publica server.order.updated al crear, renombrar, archivar o borrar un hilo.
 */
export function useChannelThreads(serverId?: string, channelId?: string, revision?: number) {
  const scope = serverId && channelId ? `${serverId}:${channelId}` : null;
  const [threads, setThreads] = useState<ThreadChannel[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const activeScope = useRef(scope);
  activeScope.current = scope;

  const loadedScope = useRef<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal, silent = false): Promise<void> => {
      if (!serverId || !channelId || !scope) {
        setThreads([]);
        setError(null);
        setIsLoading(false);
        loadedScope.current = null;
        return;
      }
      if (loadedScope.current !== scope) setThreads([]);
      const generation = ++sequence.current;
      if (!silent) {
        setIsLoading(true);
        setError(null);
      }
      try {
        const loaded = await serversApi.listThreads(serverId, channelId, true, signal);
        if (activeScope.current !== scope || sequence.current !== generation) return;
        setThreads(loaded);
        setError(null);
        loadedScope.current = scope;
      } catch (caught) {
        if (signal?.aborted || activeScope.current !== scope || sequence.current !== generation)
          return;
        // Un refresco en vivo que falla conserva la lista que ya se ve.
        if (!silent)
          setError(getUserErrorMessage(caught, 'No se pudieron cargar los hilos del canal.'));
      } finally {
        if (activeScope.current === scope && sequence.current === generation) setIsLoading(false);
      }
    },
    [channelId, scope, serverId],
  );

  useEffect(() => {
    if (!scope) {
      setThreads([]);
      setError(null);
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    void load(controller.signal, loadedScope.current === scope);
    return () => controller.abort();
  }, [load, scope, revision]);

  const upsert = useCallback((thread: ThreadChannel) => {
    setThreads((current) => {
      const next = current.filter((item) => item.id !== thread.id);
      return [thread, ...next];
    });
  }, []);

  const remove = useCallback((threadId: string) => {
    setThreads((current) => current.filter((thread) => thread.id !== threadId));
  }, []);

  return {
    threads,
    isLoading,
    error,
    reload: () => load(),
    upsert,
    remove,
  };
}
