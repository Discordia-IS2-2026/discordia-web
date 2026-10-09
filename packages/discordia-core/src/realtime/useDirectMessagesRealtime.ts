import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getMessagingSocketUrl } from '../api/messagingClient';
import { directMessagesApi } from '../api/directMessages';
import { getStoredSession } from '../auth/authStorage';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';
import type { DirectEvent } from '../types/direct';

type Listener = (event: DirectEvent) => void;
export interface DirectMessagesRealtime {
  isConnected: boolean;
  connectionError: string | null;
  syncVersion: number;
  subscribe: (listener: Listener) => () => void;
}
const EVENTS = [
  'direct.message.created',
  'direct.message.updated',
  'direct.message.deleted',
  'direct.reaction.added',
  'direct.reaction.removed',
] as const;

/** One authenticated inbox socket, shared by all private conversations on screen. */
export function useDirectMessagesRealtime(onEvent: Listener): DirectMessagesRealtime {
  const { user, accessToken } = useAuth();
  const userId = user?.id;
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const listeners = useRef(new Set<Listener>());
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!userId || !accessToken) return;
    let cancelled = false;
    const token = getStoredSession()?.access_token ?? accessToken;
    const socket = io(`${getMessagingSocketUrl()?.replace(/\/$/, '') ?? ''}/direct`, {
      ...getDiscordiaConfig().socketOptions,
      auth: { token },
      query: { token },
      forceNew: true,
      autoConnect: false,
    });
    const connected = () => {
      setIsConnected(true);
      setConnectionError(null);
      // Initial binding and every reconnect reconcile changes made while offline.
      setSyncVersion((version) => version + 1);
    };
    const disconnected = () => setIsConnected(false);
    const failed = () => {
      setIsConnected(false);
      setConnectionError('No se pudo conectar el chat en vivo.');
      // HTTP already implements single-flight access-token renewal. A namespace
      // auth rejection is not automatically retried by Socket.IO.
      void directMessagesApi
        .list()
        .then(() => {
          const renewed = getStoredSession()?.access_token;
          if (!cancelled && renewed && renewed !== socket.io.opts.query?.token) {
            socket.auth = { token: renewed };
            socket.io.opts.query = { token: renewed };
            socket.connect();
          }
        })
        .catch(() => {});
    };
    const eventReceived = (event: DirectEvent) => {
      // The server enforces this too; keep unrelated data out of the UI.
      if (!event.conversation?.participantIds.includes(userId)) return;
      onEventRef.current(event);
      for (const listener of listeners.current) listener(event);
    };
    const refreshToken = () => {
      const nextToken = getStoredSession()?.access_token ?? accessToken;
      socket.auth = { token: nextToken };
      socket.io.opts.query = { token: nextToken };
    };
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    socket.io.on('reconnect_attempt', refreshToken);
    EVENTS.forEach((type) => socket.on(type, eventReceived));
    const timer = setTimeout(() => socket.connect(), 0);
    const resume = () => {
      if (socket.connected) setSyncVersion((version) => version + 1);
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') resume();
    };
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('focus', resume);
      document.addEventListener('visibilitychange', visibility);
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.io.off('reconnect_attempt', refreshToken);
      socket.disconnect();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('focus', resume);
        document.removeEventListener('visibilitychange', visibility);
      }
      setIsConnected(false);
    };
  }, [userId, accessToken]);
  return { isConnected, connectionError, syncVersion, subscribe };
}
