import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

import { getMessagingSocketUrl } from '../api/messagingClient';
import { getStoredSession } from '../contexts/authStorage';
import { useAuth } from './useAuth';
import { useChannelConversation } from './useChannelConversation';
import type { UseChannelConversationResult } from './useChannelConversation';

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
export function useChannelRealtime(channelId: string | undefined): UseChannelRealtimeResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const conversation = useChannelConversation(channelId);
  const { applyMessageEvent, applyReactionEvent, catchUp, isLoading } = conversation;

  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    if (!channelId || !userId) {
      setIsConnected(false);
      return;
    }

    const accessToken = getStoredSession()?.access_token;
    if (!accessToken) {
      setConnectionError('No hay una sesion activa.');
      return;
    }

    // El mismo access token viaja en dos lugares, cada uno lo lee un servicio distinto:
    // - query.token: el Gateway lo valida en el upgrade del WebSocket (el navegador no
    //   puede mandar headers ahi) y chequea que no haya sido revocado.
    // - auth.token: discordia-messaging lo verifica con JWT_SECRET para saber quien es
    //   el usuario, sin confiar en ningun id que mande el cliente.
    // Solo WebSocket: el long-polling de Socket.IO son requests HTTP normales que el
    // Gateway no rutea.
    const socket = io(getMessagingSocketUrl(), {
      transports: ['websocket'],
      query: { channelId, token: accessToken },
      auth: { token: accessToken },
    });

    // Al reconectar usamos el token mas nuevo: el de arriba pudo vencer o haberse
    // renovado mientras el socket estaba caido.
    socket.io.on('reconnect_attempt', () => {
      const latestToken = getStoredSession()?.access_token ?? accessToken;
      socket.io.opts.query = { channelId, token: latestToken };
      socket.auth = { token: latestToken };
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

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      MESSAGE_EVENTS.forEach((event) => socket.off(event, applyMessageEvent));
      REACTION_EVENTS.forEach((event) => socket.off(event, applyReactionEvent));
      socket.disconnect();
      setIsConnected(false);
    };
  }, [channelId, userId, applyMessageEvent, applyReactionEvent]);

  useEffect(() => {
    if (isConnected && !isLoading) {
      void catchUp();
    }
  }, [isConnected, isLoading, catchUp]);

  return { ...conversation, isConnected, connectionError };
}
