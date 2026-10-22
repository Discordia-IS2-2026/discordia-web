import { getStoredSession } from '../auth/authStorage';

export const serverCacheScope = () => getStoredSession()?.user.id ?? 'anonymous';
export const serverCacheKey = (serverId: string) => `${serverCacheScope()}:${serverId}`;
