import { getDiscordiaConfig } from '../config';

/** Path propio del Socket.IO de discordia-notifications (ver docs/contracts/socket-events.md). */
export const DEFAULT_NOTIFICATIONS_SOCKET_PATH = '/notifications/socket.io';

/**
 * URL para conectar el socket de notificaciones.
 * undefined -> mismo origen (proxy de Vite en dev de la web); la mobile configura
 * la URL directa del servicio.
 */
export const getNotificationsSocketUrl = (): string | undefined =>
  getDiscordiaConfig().notificationsSocketUrl;

export const getNotificationsSocketPath = (): string =>
  getDiscordiaConfig().notificationsSocketPath ?? DEFAULT_NOTIFICATIONS_SOCKET_PATH;
