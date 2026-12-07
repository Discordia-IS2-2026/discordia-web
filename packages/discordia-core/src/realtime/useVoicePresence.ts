import { useEffect, useReducer, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { getDiscordiaConfig } from '../config';
import { useAuth } from '../auth/useAuth';
import { keepSocketTokenFresh, latestAccessToken } from './socketToken';
import type { VoicePresenceEvent, VoiceSubscribeAck } from '../types/voice';
import {
  initialVoicePresence,
  voicePresenceReducer,
  type VoicePresenceState,
} from './voicePresenceReducer';

export interface UseVoicePresenceResult {
  /** channelId -> participantes conectados. */
  presence: VoicePresenceState;
  isConnected: boolean;
}

// Path del Socket.IO de discordia-voice. Distinto de /socket.io (mensajeria) para que el
// gateway pueda rutear cada upgrade al servicio correcto.
export const VOICE_SOCKET_PATH = '/voice-socket';

/**
 * SCRUM-24 CA2: mantiene en tiempo real la lista de participantes de los canales de voz
 * que se le pasan (los del servidor que el usuario esta mirando).
 *
 * Reconexion: las "rooms" de Socket.IO se pierden al reconectar, asi que en CADA `connect`
 * se vuelve a suscribir. El ack trae el snapshot actual, que repara cualquier evento
 * perdido mientras estuvo desconectado.
 */
export function useVoicePresence(
  channelIds: readonly string[],
  // Inyectable para tests (evita mockear el modulo): por defecto es el `io` real de socket.io-client.
  createSocket: typeof io = io,
): UseVoicePresenceResult {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const hasSession = Boolean(accessToken);
  // El socket no se recrea al renovar el token: se lee de aca (ver socketToken.ts).
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    accessTokenRef.current = accessToken;
  });
  const [presence, dispatch] = useReducer(voicePresenceReducer, initialVoicePresence);
  const [isConnected, setIsConnected] = useState(false);

  // Clave estable: el efecto se re-ejecuta solo si cambia el CONJUNTO de canales, no por
  // una nueva referencia de array en cada render.
  const channelKey = [...channelIds].sort().join(',');

  useEffect(() => {
    if (!userId || !hasSession || channelKey === '') {
      dispatch({ type: 'reset' });
      setIsConnected(false);
      return;
    }
    const ids = channelKey.split(',');
    const config = getDiscordiaConfig();
    const token = latestAccessToken(accessTokenRef.current);

    const socket: Socket = createSocket(config.voiceSocketUrl, {
      path: VOICE_SOCKET_PATH,
      // El gateway autentica el upgrade leyendo ?token= (un navegador no puede mandar
      // headers en un WebSocket); voz vuelve a verificar el JWT desde `auth`.
      auth: { token },
      query: { token },
      transports: ['websocket'],
      ...config.socketOptions,
    });
    const stopTokenRefresh = keepSocketTokenFresh(socket, () => accessTokenRef.current);

    const subscribe = () => {
      socket.emit('presence:subscribe', { channelIds: ids }, (ack: VoiceSubscribeAck | { error: string }) => {
        if ('error' in ack) return; // payload invalido: no deberia pasar con ids de la API
        dispatch({ type: 'snapshot', ack });
      });
    };

    const onConnect = () => {
      setIsConnected(true);
      subscribe();
    };
    const onDisconnect = () => setIsConnected(false);
    const onJoined = (event: VoicePresenceEvent) => dispatch({ type: 'joined', event });
    const onLeft = (event: VoicePresenceEvent) => dispatch({ type: 'left', event });
    const onStreamStarted = (event: VoicePresenceEvent) =>
      dispatch({ type: 'streaming', event, streaming: true });
    const onStreamStopped = (event: VoicePresenceEvent) =>
      dispatch({ type: 'streaming', event, streaming: false });

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('voice:joined', onJoined);
    socket.on('voice:left', onLeft);
    socket.on('voice:stream_started', onStreamStarted);
    socket.on('voice:stream_stopped', onStreamStopped);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('voice:joined', onJoined);
      socket.off('voice:left', onLeft);
      socket.off('voice:stream_started', onStreamStarted);
      socket.off('voice:stream_stopped', onStreamStopped);
      stopTokenRefresh();
      socket.disconnect();
      setIsConnected(false);
    };
  }, [userId, hasSession, channelKey, createSocket]);

  return { presence, isConnected };
}
