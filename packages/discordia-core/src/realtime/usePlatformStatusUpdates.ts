import { useContext, useEffect, useRef } from 'react';
import { NotificationEventsContext } from './NotificationEventsContext';

/** El mismo WebSocket autenticado de notificaciones; snapshot al reconectar o volver a la app. */
export function usePlatformStatusUpdates(onRefresh: () => void): void {
  const { subscribe } = useContext(NotificationEventsContext);
  const callback = useRef(onRefresh);
  callback.current = onRefresh;
  useEffect(() => {
    const refresh = () => callback.current();
    const unsubscribe = subscribe({ onConnect: refresh, onPlatformStatusUpdated: refresh });
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [subscribe]);
}
