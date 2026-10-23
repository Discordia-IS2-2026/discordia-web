import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

import { getMessagingSocketUrl } from '../api/messagingClient';
import { getDiscordiaConfig } from '../config';
import { useAuth } from '../auth/useAuth';
import { useChannelConversation } from './useChannelConversation';
import type {
  ChannelConversationOptions,
  UseChannelConversationResult,
} from './useChannelConversation';

export interface UseChannelRealtimeResult extends UseChannelConversationResult {
  isConnected: boolean;
  connectionError: string | null;
}

const MESSAGE_EVENTS = ['message.created', 'message.updated', 'message.deleted'] as const;
const REACTION_EVENTS = ['reaction.added', 'reaction.removed'] as const;

/**
 * Combina la conversación (REST + estado) con el fanout en vivo por Socket.IO.
 * Un socket = un canal (el server exige `channelId` en el handshake), por lo que
 * el socket se recrea al cambiar de canal.
 *
 * Reconexión (US16 CA2): al reconectar y con la carga inicial resuelta, se llama
 * a `catchUp()` para traer lo posterior a `lastMessageId` y cerrar el hueco.
 */
export function useChannelRealtime(
  channelId: string | undefined,
  options?: ChannelConversationOptions,
): UseChannelRealtimeResult {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const conversation = useChannelConversation(channelId, options);
  const { applyMessageEvent, applyReactionEvent, catchUp, isLoading } = conversation;

  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    if (!channelId || !userId || !accessToken) {
      setIsConnected(false);
      return;
    }

    const socket = io(getMessagingSocketUrl(), {
      // Messaging todavía requiere userId en el handshake de Socket.IO.
      auth: { token: accessToken, userId },
      // El gateway autentica el upgrade del WebSocket leyendo el token del
      // query (?token=...) porque un browser no puede mandar headers en un WS.
      query: { channelId, token: accessToken },
      ...getDiscordiaConfig().socketOptions,
      autoConnect: false,
    });

    const handleConnect = () => {
      setIsConnected(true);
      setConnectionError(null);
    };
    const handleDisconnect = () => setIsConnected(false);
    const handleConnectError = (error: Error) => {
      setIsConnected(false);
      setConnectionError(error.message);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    MESSAGE_EVENTS.forEach((event) => socket.on(event, applyMessageEvent));
    REACTION_EVENTS.forEach((event) => socket.on(event, applyReactionEvent));
    // Defer the upgrade so StrictMode can discard its initial effect cleanly.
    const connectTimer = setTimeout(() => socket.connect(), 0);

    return () => {
      clearTimeout(connectTimer);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      MESSAGE_EVENTS.forEach((event) => socket.off(event, applyMessageEvent));
      REACTION_EVENTS.forEach((event) => socket.off(event, applyReactionEvent));
      socket.disconnect();
      setIsConnected(false);
    };
  }, [channelId, userId, accessToken, applyMessageEvent, applyReactionEvent]);

  useEffect(() => {
    if (isConnected && !isLoading) {
      void catchUp();
    }
  }, [isConnected, isLoading, catchUp]);

  return { ...conversation, isConnected, connectionError };
}
