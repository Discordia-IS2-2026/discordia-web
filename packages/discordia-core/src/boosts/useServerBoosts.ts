import { useEffect, useState } from 'react';

import { boostsApi, onServerBoostsChanged } from './api';
import type { ServerBoosts } from './types';

/**
 * Nivel, beneficios y progreso de boosts de un servidor, para mostrarlos en su
 * información. Si no se puede cargar devuelve null (la información del servidor
 * se sigue viendo). Se actualiza solo cuando el usuario boostea o retira.
 */
export function useServerBoosts(
  serverId: string | null | undefined,
  load: (serverId: string, signal?: AbortSignal) => Promise<ServerBoosts> = boostsApi.get,
): ServerBoosts | null {
  const [boosts, setBoosts] = useState<ServerBoosts | null>(null);

  useEffect(() => {
    setBoosts(null);
    if (!serverId) return;
    const controller = new AbortController();
    load(serverId, controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) setBoosts(summary);
      })
      .catch(() => undefined);
    const unsubscribe = onServerBoostsChanged((summary) => {
      if (summary.serverId === serverId) setBoosts(summary);
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [serverId, load]);

  return boosts;
}
