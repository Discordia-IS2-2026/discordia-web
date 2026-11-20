import { serverCacheScope } from './serverCacheScope';

const listeners = new Map<string, Set<() => void>>();

/** In-process invalidation only: no DOM, cache or permission calculation. */
export function subscribeChannelAccessChanges(
  serverId: string,
  actorId: string,
  listener: () => void,
) {
  const key = `${actorId}:${serverId}`;
  const group = listeners.get(key) ?? new Set();
  group.add(listener);
  listeners.set(key, group);
  return () => {
    group.delete(listener);
    if (!group.size) listeners.delete(key);
  };
}

/**
 * Pide recargar los permisos de canales del usuario actual en ese servidor (por
 * ejemplo, porque lo aislaron o se le levantó el aislamiento).
 */
export function notifyChannelAccessChanged(serverId: string): void {
  listeners.get(`${serverCacheScope()}:${serverId}`)?.forEach((listener) => listener());
}

export async function withChannelAccessRefresh<T>(
  serverId: string,
  operation: Promise<T>,
): Promise<T> {
  const actorId = serverCacheScope();
  const result = await operation;
  if (serverCacheScope() === actorId) {
    listeners.get(`${actorId}:${serverId}`)?.forEach((listener) => listener());
  }
  return result;
}
