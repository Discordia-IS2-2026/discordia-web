import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { ServerMember } from '../types/server';

/**
 * Miembros de un servidor para el autocompletado de menciones. Pagina hasta
 * `MAX_PAGES` (50 por página) y cachea por servidor para no repetir el fetch al
 * cambiar de canal. No usa AbortController: el fetch es compartido por todos los
 * componentes montados y escribe en la caché aunque alguno se desmonte.
 */

const MAX_PAGES = 5;

export interface UseServerMembersResult {
  members: ServerMember[];
  isLoading: boolean;
  error: string | null;
}

const EMPTY: UseServerMembersResult = { members: [], isLoading: false, error: null };

const stateByServer = new Map<string, UseServerMembersResult>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function clearServerMembersCache(): void {
  stateByServer.clear();
}

const load = async (serverId: string): Promise<void> => {
  try {
    const collected: ServerMember[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await serversApi.listMembers(serverId, cursor);
      collected.push(...result.data);
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    stateByServer.set(serverId, { members: collected, isLoading: false, error: null });
  } catch (loadError) {
    stateByServer.set(serverId, {
      members: [],
      isLoading: false,
      error: getUserErrorMessage(loadError, 'No se pudieron cargar los miembros.'),
    });
  }
  notify();
};

export function useServerMembers(serverId: string | undefined): UseServerMembersResult {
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
    stateByServer.set(serverId, { members: [], isLoading: true, error: null });
    void load(serverId);
  }, [serverId]);

  return serverId ? (stateByServer.get(serverId) ?? EMPTY) : EMPTY;
}
