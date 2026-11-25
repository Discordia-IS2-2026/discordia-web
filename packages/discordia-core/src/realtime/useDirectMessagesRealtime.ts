import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getMessagingSocketUrl } from '../api/messagingClient';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';
import type { DirectEvent } from '../types/direct';
import { keepSocketTokenFresh, latestAccessToken } from './socketToken';
import { createTypingNotifier } from './typing';

type Listener = (event: DirectEvent) => void;
/** "Está escribiendo…" en un MD: solo lo recibe el otro participante. */
export interface DirectTypingEvent {
  conversationId: string;
  userId: string;
}
type TypingListener = (event: DirectTypingEvent) => void;
export interface DirectMessagesRealtime {
  isConnected: boolean;
  connectionError: string | null;
  syncVersion: number;
  subscribe: (listener: Listener) => () => void;
  /** Avisos de "está escribiendo" del otro participante (ver useDirectTyping). */
  subscribeTyping: (listener: TypingListener) => () => void;
  /** Llamar mientras el usuario escribe en esa conversación (throttle ~3 s). */
  notifyTyping: (conversationId: string) => void;
  /** Al enviar: el próximo carácter vuelve a avisar enseguida. */
  resetTyping: (conversationId: string) => void;
}
const EVENTS = [
  'dm.created',
  'dm.updated',
  'dm.deleted',
  'dm.reaction.added',
  'dm.reaction.removed',
  'dm.pinned',
  'dm.unpinned',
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
  const typingListeners = useRef(new Set<TypingListener>());
  const notifierRef = useRef<ReturnType<typeof createTypingNotifier> | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const subscribeTyping = useCallback((listener: TypingListener) => {
    typingListeners.current.add(listener);
    return () => {
      typingListeners.current.delete(listener);
    };
  }, []);
  const notifyTyping = useCallback((conversationId: string) => {
    notifierRef.current?.notify(conversationId);
  }, []);
  const resetTyping = useCallback((conversationId: string) => {
    notifierRef.current?.reset(conversationId);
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
    const typingReceived = (event: DirectTypingEvent) => {
      if (typeof event?.conversationId !== 'string' || !event.userId || event.userId === userId)
        return;
      for (const listener of typingListeners.current) listener(event);
    };
    notifierRef.current = createTypingNotifier((conversationId) => {
      if (socket.connected) socket.emit('dm.typing.start', { conversationId });
    });
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    EVENTS.forEach((type) => socket.on(type, eventReceived));
    socket.on('dm.typing', typingReceived);
    // Sin resincronizar al volver a la pestaña: con el socket conectado no se pierde
    // nada, y recargar mostraba el chat como si se refrescara. Solo `connected`
    // (conexión inicial y reconexiones) reconcilia lo que pasó offline.
    const timer = setTimeout(() => socket.connect(), 0);
    return () => {
      clearTimeout(timer);
      notifierRef.current = null;
      stopTokenRefresh();
      socket.removeAllListeners();
      socket.disconnect();
      setIsConnected(false);
    };
  }, [userId, hasSession]);
  return {
    isConnected,
    connectionError,
    syncVersion,
    subscribe,
    subscribeTyping,
    notifyTyping,
    resetTyping,
  };
}
