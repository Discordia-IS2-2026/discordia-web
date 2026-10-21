import { useCallback, useEffect, useRef, useState } from 'react';

// One transient confirmation for the server's Roles section; errors stay in their forms.
export function useRoleSuccessToast(serverId: string) {
  const [notification, setNotification] = useState<{
    serverId: string;
    id: number;
    message: string;
  } | null>(null);
  const nextId = useRef(0);
  const clear = useCallback(() => setNotification(null), []);
  const show = useCallback(
    (message: string) => {
      setNotification({ serverId, id: ++nextId.current, message });
    },
    [serverId],
  );

  useEffect(clear, [serverId, clear]);
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(clear, 4000);
    return () => window.clearTimeout(timer);
  }, [notification, clear]);

  return { notification: notification?.serverId === serverId ? notification : null, show, clear };
}
