import type { Dispatch, SetStateAction } from 'react';

import { useMembershipEvents } from '../realtime/useMembershipEvents';
import type { ServerUpdatedEvent } from '../types/membershipEvents';
import type { Server, ServerSummary } from '../types/server';

const isNewer = (candidate: string, known: string | undefined): boolean => {
  if (known === undefined) return true;
  const candidateTime = Date.parse(candidate);
  const knownTime = Date.parse(known);
  return Number.isNaN(knownTime) || (!Number.isNaN(candidateTime) && candidateTime > knownTime);
};

/**
 * Aplica una edición (evento server.updated o la respuesta del PATCH) a una lista de
 * servidores. Solo si su `updatedAt` es posterior al conocido: uno más viejo o igual
 * (duplicado, desorden, el eco del propio PATCH) se ignora, igual que uno de un
 * servidor que no está en la lista. Sin cambios devuelve la misma lista, así sirve
 * directo en `setServers((current) => applyServerUpdate(current, update))`.
 */
export function applyServerUpdate<T extends ServerSummary>(
  servers: T[],
  update: ServerUpdatedEvent,
): T[] {
  const index = servers.findIndex((server) => server.id === update.serverId);
  const current = servers[index];
  if (!current || !isNewer(update.updatedAt, current.updatedAt)) return servers;
  const next = [...servers];
  next[index] = {
    ...current,
    name: update.name,
    iconUrl: update.iconUrl,
    bannerUrl: update.bannerUrl,
    updatedAt: update.updatedAt,
  };
  return next;
}

/** La respuesta de PATCH /servers/{id} con la forma del evento, para applyServerUpdate. */
export const serverUpdateFrom = (server: Server): ServerUpdatedEvent => ({
  serverId: server.id,
  name: server.name,
  iconUrl: server.iconUrl,
  bannerUrl: server.bannerUrl ?? null,
  updatedAt: server.updatedAt,
});

/**
 * Mantiene una lista de servidores al día con server.updated (socket de
 * notificaciones, requiere UnreadProvider). Para web y mobile: le pasan el setter de
 * su lista y el rail, las cabeceras y las cards se actualizan solos.
 */
export function useServerUpdates<T extends ServerSummary>(
  setServers: Dispatch<SetStateAction<T[]>>,
): void {
  useMembershipEvents({
    onServerUpdated: (event) => setServers((current) => applyServerUpdate(current, event)),
  });
}
