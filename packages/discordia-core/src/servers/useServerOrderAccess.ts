import { useCallback, useEffect, useRef, useState } from 'react';

import { serversApi } from '../api/servers';
import { useAuth } from '../auth/useAuth';

/** UI capability plus an uncached check before every order write. Backend remains authoritative. */
export function useServerOrderAccess(serverId: string | undefined, ownerId: string | undefined) {
  const { user } = useAuth();
  const userId = user?.id;
  const key = `${serverId ?? ''}:${userId ?? ''}`;
  const current = useRef(key);
  current.current = key;
  const request = useRef(0);
  const [access, setAccess] = useState<{ key: string; allowed: boolean } | null>(null);

  const verify = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      if (!serverId || !userId) return false;
      const sequence = ++request.current;
      try {
        const permissions = await serversApi.getDefaultPermissions(serverId, signal);
        if (signal?.aborted || current.current !== key || sequence !== request.current)
          return false;
        const allowed = permissions.serverId === serverId && permissions.canManage === true;
        setAccess({ key, allowed });
        return allowed;
      } catch (error) {
        if (!signal?.aborted && current.current === key && sequence === request.current) {
          setAccess({ key, allowed: false });
        }
        throw error;
      }
    },
    [serverId, userId, key],
  );

  useEffect(() => {
    const controller = new AbortController();
    void verify(controller.signal).catch(() => {});
    const refresh = () => {
      void verify(controller.signal).catch(() => {});
    };
    const canListen =
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function' &&
      typeof window.removeEventListener === 'function';
    if (canListen) window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      if (canListen) window.removeEventListener('focus', refresh);
    };
  }, [verify]);

  const canReorder = Boolean(
    serverId && userId && (access?.key === key ? access.allowed : ownerId === userId),
  );
  return { canReorder, verify };
}
