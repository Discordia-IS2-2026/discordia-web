import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { ServerRole } from '../types/server';
import { serverCacheKey } from './serverCacheScope';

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
const revisions = new Map<string, number>();
// Invalidation metadata, not role data: late committed PUT responses cannot resurrect deleted UUIDs.
const removedByServer = new Map<string, Set<string>>();
let epoch = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function clearServerRolesCache(): void {
  epoch++;
  revisions.clear();
  removedByServer.clear();
  stateByServer.clear();
  notify();
}

/** Authoritative management responses feed the SAME cache used by mentions. */
export function setServerRolesCache(serverId: string, roles: ServerRole[]): void {
  const key = serverCacheKey(serverId);
  revisions.set(key, (revisions.get(key) ?? 0) + 1);
  stateByServer.set(key, {
    roles: roles
      .filter((role) => role.serverId === serverId && !removedByServer.get(key)?.has(role.id))
      .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id)),
    isLoading: false,
    error: null,
  });
  notify();
}

export function upsertServerRoleCache(serverId: string, role: ServerRole): void {
  if (role.serverId !== serverId) throw new Error('role belongs to another server');
  const current = stateByServer.get(serverCacheKey(serverId))?.roles ?? [];
  setServerRolesCache(serverId, [...current.filter((item) => item.id !== role.id), role]);
}

export function removeServerRoleCache(serverId: string, roleId: string): void {
  const key = serverCacheKey(serverId);
  const removed = removedByServer.get(key) ?? new Set();
  removed.add(roleId);
  removedByServer.set(key, removed);
  const current = stateByServer.get(serverCacheKey(serverId))?.roles ?? [];
  // Bump the revision even if empty: an older mention GET must not restore the role.
  setServerRolesCache(
    serverId,
    current.filter((role) => role.id !== roleId),
  );
}

const load = async (serverId: string): Promise<void> => {
  const key = serverCacheKey(serverId);
  const startedEpoch = epoch,
    revision = revisions.get(key) ?? 0;
  const current = () => startedEpoch === epoch && revision === (revisions.get(key) ?? 0);
  try {
    const result = await serversApi.listRoles(serverId);
    if (!current()) return;
    stateByServer.set(key, {
      roles: result.data.filter((role) => role.serverId === serverId),
      isLoading: false,
      error: null,
    });
  } catch (loadError) {
    if (!current()) return;
    stateByServer.set(key, {
      roles: [],
      isLoading: false,
      error: getUserErrorMessage(loadError, 'No se pudieron cargar los roles.'),
    });
  }
  notify();
};

export function useServerRoles(
  serverId: string | undefined,
  loadOnMount = true,
): UseServerRolesResult {
  const [, setVersion] = useState(0);
  const key = serverId ? serverCacheKey(serverId) : undefined;

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!serverId || !loadOnMount) return;
    const existing = stateByServer.get(key!);
    // Reintenta si la carga anterior falló; no repite si ya está lista o en vuelo.
    if (existing && !existing.error) return;
    stateByServer.set(key!, { roles: [], isLoading: true, error: null });
    notify();
    void load(serverId);
  }, [serverId, key, loadOnMount]);

  return key ? (stateByServer.get(key) ?? EMPTY) : EMPTY;
}
