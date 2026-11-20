import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getMessagingSocketUrl } from '../api/messagingClient';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';
import type { DirectEvent } from '../types/direct';
import { keepSocketTokenFresh, latestAccessToken } from './socketToken';

type Listener = (event: DirectEvent) => void;
export interface DirectMessagesRealtime {
  isConnected: boolean;
  connectionError: string | null;
  syncVersion: number;
  subscribe: (listener: Listener) => () => void;
}
const EVENTS = [
  'dm.created',
  'dm.updated',
  'dm.deleted',
  'dm.reaction.added',
  'dm.reaction.removed',
] as const;

/** One authenticated inbox socket, shared by all private conversations on screen. */
export function useDirectMessagesRealtime(onEvent: Listener): DirectMessagesRealtime {
  const { user, accessToken } = useAuth();
  const userId = user?.id;
  const hasSession = Boolean(accessToken);
  // El socket no se recrea al renovar el token: se lee de acá (ver socketToken.ts).
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    accessTokenRef.current = accessToken;
  });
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
    if (!userId || !hasSession) return;
    const token = latestAccessToken(accessTokenRef.current);
    const socket = io(`${getMessagingSocketUrl()?.replace(/\/$/, '') ?? ''}/direct`, {
      ...getDiscordiaConfig().socketOptions,
      auth: { token },
      query: { token },
      forceNew: true,
      autoConnect: false,
    });
    // Renueva el token vencido y reintenta también si el namespace rechazó el handshake
    // (Socket.IO no reintenta solo un rechazo del middleware).
    const stopTokenRefresh = keepSocketTokenFresh(socket, () => accessTokenRef.current);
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
    };
    const eventReceived = (event: DirectEvent) => {
      // The server enforces this too; keep unrelated data out of the UI.
      if (!event.conversation?.participantIds.includes(userId)) return;
      onEventRef.current(event);
      for (const listener of listeners.current) listener(event);
    };
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    EVENTS.forEach((type) => socket.on(type, eventReceived));
    // Sin resincronizar al volver a la pestaña: con el socket conectado no se pierde
    // nada, y recargar mostraba el chat como si se refrescara. Solo `connected`
    // (conexión inicial y reconexiones) reconcilia lo que pasó offline.
    const timer = setTimeout(() => socket.connect(), 0);
    return () => {
      clearTimeout(timer);
      stopTokenRefresh();
      socket.removeAllListeners();
      socket.disconnect();
      setIsConnected(false);
    };
  }, [userId, hasSession]);
  return { isConnected, connectionError, syncVersion, subscribe };
}
