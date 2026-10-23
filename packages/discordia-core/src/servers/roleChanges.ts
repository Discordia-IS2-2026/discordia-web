import { serverCacheKey } from './serverCacheScope';

export type RoleChange = { type: 'deleted' | 'assignments'; roleId: string };
const listeners = new Map<string, Set<(change: RoleChange) => void>>();

/** In-process invalidation only. No DOM, realtime guarantees or parallel data cache. */
export function subscribeRoleChanges(serverId: string, listener: (change: RoleChange) => void) {
  const key = serverCacheKey(serverId);
  const group = listeners.get(key) ?? new Set();
  group.add(listener);
  listeners.set(key, group);
  return () => {
    group.delete(listener);
    if (!group.size) listeners.delete(key);
  };
}

export function notifyRoleChange(serverId: string, change: RoleChange) {
  listeners.get(serverCacheKey(serverId))?.forEach((listener) => listener(change));
}
