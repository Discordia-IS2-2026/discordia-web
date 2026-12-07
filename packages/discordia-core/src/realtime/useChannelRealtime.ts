import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

import { getMessagingSocketUrl } from '../api/messagingClient';
import { getDiscordiaConfig } from '../config';
import { useAuth } from '../auth/useAuth';
import { keepSocketTokenFresh, latestAccessToken } from './socketToken';
import { createTypingNotifier, useTypingUsers } from './typing';
import type { MessageEvent } from '../types/message';
import { useChannelConversation } from './useChannelConversation';
import type {
  ChannelConversationOptions,
  UseChannelConversationResult,
} from './useChannelConversation';

export interface UseChannelRealtimeResult extends UseChannelConversationResult {
  isConnected: boolean;
  connectionError: string | null;
  /** Otros usuarios escribiendo en este canal ahora ("está escribiendo…"). */
  typingUserIds: string[];
  /** Llamar mientras el usuario escribe: avisa al canal como mucho cada ~3 s. */
  notifyTyping: () => void;
}

interface TypingEvent {
  channelId: string;
  userId: string;
}

const MESSAGE_EVENTS = ['message.created', 'message.updated', 'message.deleted'] as const;
const REACTION_EVENTS = ['reaction.added', 'reaction.removed'] as const;
const PIN_EVENTS = ['message.pinned', 'message.unpinned'] as const;

/**
 * Combina la conversación (REST + estado) con el fanout en vivo por Socket.IO.
 * Un socket = un canal (el server exige `channelId` en el handshake), por lo que
 * el socket se recrea al cambiar de canal.
 *
 * Reconexión (US16 CA2): al conectar y con la carga inicial resuelta, se llama
 * a `catchUp()` para traer lo posterior a `lastMessageId` y cerrar el hueco. Si
 * el socket se había caído (red, pestaña o app en segundo plano), en lugar de eso
 * `resync()`: además vuelve a pedir la ventana cargada, para las ediciones y los
 * borrados que pasaron sin socket (H-09). Sin caída no hay pedidos extra.
 *
 * Token: el socket NO se recrea cuando se renueva el access token (solo depende de que
 * haya sesión). Cada reintento usa el último guardado y, si vence, se renueva solo
 * (ver socketToken.ts).
 */
export function useChannelRealtime(
  channelId: string | undefined,
  options?: ChannelConversationOptions,
): UseChannelRealtimeResult {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const hasSession = Boolean(accessToken);
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    accessTokenRef.current = accessToken;
  });
  const conversation = useChannelConversation(channelId, options);
  const {
    applyMessageEvent,
    applyReactionEvent,
    applyPollEvent,
    applyPinEvent,
    catchUp,
    resync,
    isLoading,
  } = conversation;

  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  // El socket de este canal estuvo conectado y se cayó: la próxima conexión resincroniza.
  const wasConnectedRef = useRef(false);
  const missedEventsRef = useRef(false);
  const typing = useTypingUsers();
  const { started: typingStarted, stopped: typingStopped, clear: clearTyping } = typing;
  const notifierRef = useRef<ReturnType<typeof createTypingNotifier> | null>(null);

  useEffect(() => {
    if (!channelId || !userId || !hasSession) {
      setIsConnected(false);
      return;
    }

    const token = latestAccessToken(accessTokenRef.current);
    const socket = io(getMessagingSocketUrl(), {
      // Messaging todavía requiere userId en el handshake de Socket.IO.
      auth: { token, userId },
      // El gateway autentica el upgrade del WebSocket leyendo el token del
      // query (?token=...) porque un browser no puede mandar headers en un WS.
      query: { channelId, token },
      ...getDiscordiaConfig().socketOptions,
      autoConnect: false,
    });
    const stopTokenRefresh = keepSocketTokenFresh(socket, () => accessTokenRef.current);
    wasConnectedRef.current = false;
    missedEventsRef.current = false;

    const handleConnect = () => {
      wasConnectedRef.current = true;
      setIsConnected(true);
      setConnectionError(null);
    };
    const handleDisconnect = () => {
      if (wasConnectedRef.current) missedEventsRef.current = true;
      setIsConnected(false);
      // Sin socket no llegan avisos nuevos: no dejar a nadie "escribiendo".
      clearTyping();
    };
    const handleTyping = (event: TypingEvent) => {
      if (event?.channelId !== channelId || !event.userId || event.userId === userId) return;
      typingStarted(event.userId);
    };
    // Llegó su mensaje: deja de "escribir" sin esperar a que venza el aviso.
    const handleCreated = (event: MessageEvent) => typingStopped(event.authorId);
    notifierRef.current = createTypingNotifier(() => {
      if (socket.connected) socket.emit('typing.start');
    });
    const handleConnectError = (error: Error) => {
      setIsConnected(false);
      setConnectionError(error.message);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    MESSAGE_EVENTS.forEach((event) => socket.on(event, applyMessageEvent));
    REACTION_EVENTS.forEach((event) => socket.on(event, applyReactionEvent));
    socket.on('poll.updated', applyPollEvent);
    PIN_EVENTS.forEach((event) => socket.on(event, applyPinEvent));
    socket.on('typing', handleTyping);
    socket.on('message.created', handleCreated);
    // Defer the upgrade so StrictMode can discard its initial effect cleanly.
    const connectTimer = setTimeout(() => socket.connect(), 0);

    return () => {
      clearTimeout(connectTimer);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      MESSAGE_EVENTS.forEach((event) => socket.off(event, applyMessageEvent));
      REACTION_EVENTS.forEach((event) => socket.off(event, applyReactionEvent));
      socket.off('poll.updated', applyPollEvent);
      PIN_EVENTS.forEach((event) => socket.off(event, applyPinEvent));
      socket.off('typing', handleTyping);
      socket.off('message.created', handleCreated);
      notifierRef.current = null;
      stopTokenRefresh();
      socket.disconnect();
      setIsConnected(false);
      clearTyping();
    };
  }, [
    channelId,
    userId,
    hasSession,
    applyMessageEvent,
    applyReactionEvent,
    applyPollEvent,
    applyPinEvent,
    typingStarted,
    typingStopped,
    clearTyping,
  ]);

  useEffect(() => {
    if (!isConnected || isLoading) return;
    if (missedEventsRef.current) {
      missedEventsRef.current = false;
      void resync();
    } else {
      void catchUp();
    }
  }, [isConnected, isLoading, catchUp, resync]);

  const notifyTyping = useCallback(() => {
    if (channelId) notifierRef.current?.notify(channelId);
  }, [channelId]);
  const { send: sendMessage } = conversation;
  // Al enviar se reinicia el throttle: si sigue escribiendo, vuelve a avisar enseguida.
  const send = useCallback<UseChannelConversationResult['send']>(
    (content, sendOptions) => {
      if (channelId) notifierRef.current?.reset(channelId);
      return sendMessage(content, sendOptions);
    },
    [channelId, sendMessage],
  );

  return {
    ...conversation,
    send,
    isConnected,
    connectionError,
    typingUserIds: typing.userIds,
    notifyTyping,
  };
}
