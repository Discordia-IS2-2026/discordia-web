import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { DefaultPermissions } from '../types/server';

/**
 * Permisos por defecto y efectivos del usuario actual en un servidor. Se usa en
 * el autocompletado para ofrecer `@everyone` solo si `actorPermissions` incluye
 * `MENTION_EVERYONE`. Cachea por servidor y comparte el fetch entre canales.
 */

export interface UseServerPermissionsResult {
  permissions: DefaultPermissions | null;
  isLoading: boolean;
  error: string | null;
}

const EMPTY: UseServerPermissionsResult = { permissions: null, isLoading: false, error: null };

const stateByServer = new Map<string, UseServerPermissionsResult>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function clearServerPermissionsCache(): void {
  stateByServer.clear();
  notify();
}

const load = async (serverId: string): Promise<void> => {
  try {
    const permissions = await serversApi.getDefaultPermissions(serverId);
    stateByServer.set(serverId, { permissions, isLoading: false, error: null });
  } catch (loadError) {
    stateByServer.set(serverId, {
      permissions: null,
      isLoading: false,
      error: getUserErrorMessage(loadError, 'No se pudieron cargar los permisos.'),
    });
  }
  notify();
};

export function useServerPermissions(serverId: string | undefined): UseServerPermissionsResult {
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
    stateByServer.set(serverId, { permissions: null, isLoading: true, error: null });
    void load(serverId);
  }, [serverId]);

  return serverId ? (stateByServer.get(serverId) ?? EMPTY) : EMPTY;
}
