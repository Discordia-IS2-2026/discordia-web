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
