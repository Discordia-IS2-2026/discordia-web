import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { getNotificationsSocketUrl } from '../api/messagingClient';
import { getStoredSession } from '../auth/authStorage';
import { getDiscordiaConfig } from '../config';

/** Path propio de discordia-notifications (el default /socket.io es de mensajería). */
export const NOTIFICATIONS_SOCKET_PATH = '/notifications/socket.io';

/** Lo que el provider usa del socket (permite inyectar uno falso en tests). */
export type NotificationsSocket = Pick<Socket, 'on' | 'off' | 'connect' | 'disconnect' | 'active'>;

export type NotificationsSocketFactory = (token: string) => NotificationsSocket;

/**
 * Socket.IO de notificaciones. El token va en `auth.token` (lo valida
 * discordia-notifications) y en `query.token` (lo valida el gateway en el
 * upgrade: un browser no puede mandar headers en un WebSocket). Solo WebSocket:
 * el gateway no proxya el polling HTTP.
 */
export const createNotificationsSocket: NotificationsSocketFactory = (token) => {
  const socket = io(getNotificationsSocketUrl(), {
    transports: ['websocket'],
    ...getDiscordiaConfig().socketOptions,
    path: NOTIFICATIONS_SOCKET_PATH,
    auth: { token },
    query: { token },
  });

  // El access token se renueva con el refresh (api/client.ts) sin recrear el
  // socket: cada reintento de conexión usa el último guardado.
  socket.io.on('reconnect_attempt', () => {
    const latest = getStoredSession()?.access_token;
    if (!latest) return;
    socket.auth = { token: latest };
    socket.io.opts.query = { ...socket.io.opts.query, token: latest };
  });

  return socket;
};
