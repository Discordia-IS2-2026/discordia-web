import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { ServerRole } from '../types/server';

/**
 * Roles de un servidor para el autocompletado de menciones y para resolver el
 * nombre del chip (`<@&roleId>`, CA2). Cachea por servidor: el fetch se comparte
 * entre el composer y la lista de mensajes del mismo servidor. No usa
 * AbortController: la carga es compartida y escribe en la caché aunque el
 * componente que la disparó se desmonte.
 */

export interface UseServerRolesResult {
  roles: ServerRole[];
  isLoading: boolean;
  error: string | null;
}

const EMPTY: UseServerRolesResult = { roles: [], isLoading: false, error: null };

const stateByServer = new Map<string, UseServerRolesResult>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function clearServerRolesCache(): void {
  stateByServer.clear();
  notify();
}

const load = async (serverId: string): Promise<void> => {
  try {
    const result = await serversApi.listRoles(serverId);
    stateByServer.set(serverId, { roles: result.data, isLoading: false, error: null });
  } catch (loadError) {
    stateByServer.set(serverId, {
      roles: [],
      isLoading: false,
      error: getUserErrorMessage(loadError, 'No se pudieron cargar los roles.'),
    });
  }
  notify();
};

export function useServerRoles(serverId: string | undefined): UseServerRolesResult {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!serverId) return;
    const existing = stateByServer.get(serverId);
    // Reintenta si la carga anterior falló; no repite si ya está lista o en vuelo.
    if (existing && !existing.error) return;
    stateByServer.set(serverId, { roles: [], isLoading: true, error: null });
    void load(serverId);
  }, [serverId]);

  return serverId ? (stateByServer.get(serverId) ?? EMPTY) : EMPTY;
}
