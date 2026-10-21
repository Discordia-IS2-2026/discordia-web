import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import { useAuth } from '../auth/useAuth';
import type { DefaultPermissions } from '../types/server';
import { serverCacheKey } from './serverCacheScope';

/**
 * Permisos por defecto y efectivos del usuario actual en un servidor. Se usa en
 * el autocompletado para ofrecer `@everyone` solo si `actorPermissions` incluye
 * `MENTION_EVERYONE`. Cachea por servidor **y usuario** (los permisos efectivos
 * dependen del actor) y comparte el fetch entre canales.
 */

export interface UseServerPermissionsResult {
  permissions: DefaultPermissions | null;
  isLoading: boolean;
  error: string | null;
}

const EMPTY: UseServerPermissionsResult = { permissions: null, isLoading: false, error: null };

const stateByActor = new Map<string, UseServerPermissionsResult>();
const revisions = new Map<string, number>();
let epoch = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const cacheKey = (serverId: string, userId: string | null): string =>
  `${userId ?? 'anonymous'}:${serverId}`;

export function clearServerPermissionsCache(): void {
  epoch++;
  revisions.clear();
  stateByActor.clear();
  notify();
}

export async function refreshServerPermissions(serverId: string): Promise<void> {
  const key = serverCacheKey(serverId);
  revisions.set(key, (revisions.get(key) ?? 0) + 1);
  stateByActor.set(key, { permissions: null, isLoading: true, error: null });
  notify();
  await load(serverId, key);
}

const load = async (serverId: string, key: string): Promise<void> => {
  const startedEpoch = epoch,
    revision = revisions.get(key) ?? 0;
  const current = () => startedEpoch === epoch && revision === (revisions.get(key) ?? 0);
  try {
    const permissions = await serversApi.getDefaultPermissions(serverId);
    if (!current()) return;
    stateByActor.set(key, { permissions, isLoading: false, error: null });
  } catch (loadError) {
    if (!current()) return;
    stateByActor.set(key, {
      permissions: null,
      isLoading: false,
      error: getUserErrorMessage(loadError, 'No se pudieron cargar los permisos.'),
    });
  }
  notify();
};

export function useServerPermissions(serverId: string | undefined): UseServerPermissionsResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const key = serverId && userId ? cacheKey(serverId, userId) : null;
  const [, setVersion] = useState(0);
  const cacheEpoch = epoch;

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!serverId || !key) return;
    const existing = stateByActor.get(key);
    // Reintenta si la carga anterior falló; no repite si ya está lista o en vuelo.
    if (existing && !existing.error) return;
    stateByActor.set(key, { permissions: null, isLoading: true, error: null });
    notify();
    void load(serverId, key);
  }, [serverId, key, cacheEpoch]);

  return key ? (stateByActor.get(key) ?? EMPTY) : EMPTY;
}
