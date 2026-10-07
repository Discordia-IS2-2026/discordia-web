import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';

/** Server subscription independent of the selected chat. Reconnects catch up via REST. */
export function useServerOrderRealtime(
  serverId: string | undefined,
  onRefresh: () => void,
  enabled = true,
) {
  const { user, accessToken } = useAuth();
  const callback = useRef(onRefresh);
  callback.current = onRefresh;
  const userId = user?.id;
  useEffect(() => {
    if (!serverId || !userId || !accessToken || !enabled) return;
    const config = getDiscordiaConfig();
    const url = config.serversSocketUrl ?? (/^https?:/.test(config.apiUrl) ? config.apiUrl : undefined);
    const socket = io(url, {
      ...config.socketOptions,
      path: '/servers/socket.io',
      auth: { token: accessToken, userId },
      query: { serverId, token: accessToken },
      autoConnect: false,
    });
    const refresh = () => callback.current();
    const changed = (event: { serverId?: string } | null) => {
      if (event?.serverId === serverId) refresh();
    };
    socket.on('connect', refresh);
    socket.on('server.order.updated', changed);
    // StrictMode discards its first effect immediately. Avoid starting a
    // WebSocket upgrade for that abandoned mount (or a quick route change).
    const connectTimer = setTimeout(() => socket.connect(), 0);
    return () => {
      clearTimeout(connectTimer);
      socket.off('connect', refresh);
      socket.off('server.order.updated', changed);
      socket.disconnect();
    };
  }, [serverId, userId, accessToken, enabled]);
}
