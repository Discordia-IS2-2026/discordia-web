import { useCallback, useEffect, useState } from 'react';

import { getUserErrorMessage, serversApi, useServerUpdates } from '@discordia/core';
import type { ServerStatus, ServerSummary } from '@discordia/core';

/** Servidores del usuario: carga inicial, reintento y cambios en vivo. */
export function useServerList() {
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Nombre, ícono y banner editados por cualquier miembro con permisos (server.updated).
  useServerUpdates(setServers);

  const reload = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);

    try {
      setServers(await serversApi.list(signal));
    } catch (caught) {
      if (signal?.aborted) return;
      setError(getUserErrorMessage(caught, 'No se pudieron cargar tus servidores.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  // La suspensión no quita la membresía: el servidor sigue en la lista, marcado.
  const setServerStatus = useCallback((id: string, status: ServerStatus) => {
    setServers((current) =>
      current.map((server) => (server.id === id ? { ...server, status } : server)),
    );
  }, []);

  const removeServer = useCallback((id: string) => {
    setServers((current) => current.filter((server) => server.id !== id));
  }, []);

  return { servers, setServers, isLoading, error, reload, setServerStatus, removeServer };
}
