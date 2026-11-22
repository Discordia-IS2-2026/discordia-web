import { useCallback, useEffect, useRef, useState } from 'react';

import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { ThreadChannel } from '@discordia/core';

/**
 * Hilos del canal abierto. Se cargan una vez al entrar y se actualizan con las
 * altas/bajas que hace esta sesión; el backend no publica eventos de hilos.
 */
export function useChannelThreads(serverId?: string, channelId?: string) {
  const scope = serverId && channelId ? `${serverId}:${channelId}` : null;
  const [threads, setThreads] = useState<ThreadChannel[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const activeScope = useRef(scope);
  activeScope.current = scope;

  const load = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      if (!serverId || !channelId || !scope) {
        setThreads([]);
        setError(null);
        setIsLoading(false);
        return;
      }
      const generation = ++sequence.current;
      setIsLoading(true);
      setError(null);
      try {
        const loaded = await serversApi.listThreads(serverId, channelId, true, signal);
        if (activeScope.current !== scope || sequence.current !== generation) return;
        setThreads(loaded);
      } catch (caught) {
        if (signal?.aborted || activeScope.current !== scope || sequence.current !== generation)
          return;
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
    void load(controller.signal);
    return () => controller.abort();
  }, [load, scope]);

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
