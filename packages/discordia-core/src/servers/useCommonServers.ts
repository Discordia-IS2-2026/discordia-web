import { useCallback, useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { CommonServer } from '../types/server';

export interface UseCommonServersResult {
  servers: CommonServer[];
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Servidores activos en comun con otro usuario (CA1). La interseccion la
 * resuelve discordia-servers: nunca se pide la lista completa del otro.
 */
export function useCommonServers(
  userId: string | null | undefined,
  enabled = true,
): UseCommonServersResult {
  const [servers, setServers] = useState<CommonServer[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(userId && enabled));
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!userId || !enabled) {
      setServers([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    serversApi
      .listCommonServers(userId, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setServers(response.data);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setServers([]);
        setError(
          getUserErrorMessage(
            caught,
            'No pudimos cargar los servidores en común.',
          ),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [userId, enabled, revision]);

  const reload = useCallback(() => setRevision((current) => current + 1), []);

  return { servers, isLoading, error, reload };
}
