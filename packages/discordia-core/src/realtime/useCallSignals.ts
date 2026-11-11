import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { getDiscordiaConfig } from '../config';
import { useAuth } from '../auth/useAuth';
import type {
  CallAcceptedEvent,
  CallEndedEvent,
  CallIncomingEvent,
  CallSignalHandlers,
} from '../types/call';
import { VOICE_SOCKET_PATH } from './useVoicePresence';

/**
 * Señales de llamadas privadas por el socket de voz (el mismo path que la presencia). El servidor
 * mete cada conexion en una sala personal: no hace falta suscribirse a nada. Los eventos llegan a
 * TODOS los dispositivos del usuario.
 *
 * Los handlers se leen de una ref: cambiarlos entre renders NO reconecta el socket. En cada
 * `connect` (incluida la reconexion) se llama onConnected para que el consumidor repare eventos
 * perdidos con GET /voice/calls/current.
 */
export function useCallSignals(
  handlers: CallSignalHandlers,
  // Inyectable para tests, igual que useVoicePresence.
  createSocket: typeof io = io,
) {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!userId || !accessToken) return;
    const config = getDiscordiaConfig();
    const socket: Socket = createSocket(config.voiceSocketUrl, {
      path: VOICE_SOCKET_PATH,
      auth: { token: accessToken },
      query: { token: accessToken },
      transports: ['websocket'],
      ...config.socketOptions,
    });

    const onConnect = () => handlersRef.current.onConnected?.();
    const onIncoming = (event: CallIncomingEvent) => handlersRef.current.onIncoming?.(event);
    const onAccepted = (event: CallAcceptedEvent) => handlersRef.current.onAccepted?.(event);
    const onEnded = (event: CallEndedEvent) => handlersRef.current.onEnded?.(event);

    socket.on('connect', onConnect);
    socket.on('call:incoming', onIncoming);
    socket.on('call:accepted', onAccepted);
    socket.on('call:ended', onEnded);
    return () => {
      socket.off('connect', onConnect);
      socket.off('call:incoming', onIncoming);
      socket.off('call:accepted', onAccepted);
      socket.off('call:ended', onEnded);
      socket.disconnect();
    };
  }, [userId, accessToken, createSocket]);
}
