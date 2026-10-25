import type { ManagerOptions, SocketOptions } from 'socket.io-client';
import type { StompConfig } from '@stomp/stompjs';

import type { StorageAdapter } from './storage';

export interface ApiRoute {
  prefix: string;
  baseUrl: string;
}

export interface DiscordiaConfig {
  apiUrl: string;
  messagingUrl: string;
  storage: StorageAdapter;
  /**
   * Prefijos de ruta que se envían a otra base en vez de `apiUrl`.
   * Replica el routing del proxy de Vite (dev) para plataformas donde no hay proxy.
   */
  apiRoutes?: readonly ApiRoute[];
  /**
   * URL del socket de mensajería. Si se omite, Socket.IO conecta al mismo origen
   * (comportamiento del proxy de Vite en desarrollo de la web).
   */
  messagingSocketUrl?: string;
  /**
   * URL del socket de notificaciones (`discordia-notifications`). Si se omite,
   * conecta al mismo origen (proxy de Vite en dev de la web) usando
   * `notificationsSocketPath`.
   */
  notificationsSocketUrl?: string;
  /** Path del socket de notificaciones. Por defecto `/notifications/socket.io`. */
  notificationsSocketPath?: string;
  /** Direct RabbitMQ Web STOMP endpoint for server list notifications. */
  rabbitmqWsUrl?: string;
  rabbitmqOptions?: Pick<StompConfig, 'forceBinaryWSFrames' | 'appendMissingNULLonIncoming'>;
  /**
   * URL del socket de presencia de voz. Si se omite, Socket.IO conecta al mismo origen
   * (proxy de Vite en la web). En mobile: la URL del gateway, que rutea /voice-socket.
   */
  voiceSocketUrl?: string;
  /**
   * URL del socket de presencia de usuario (`discordia-presence`). Si se omite, conecta al
   * mismo origen (proxy de Vite en la web). En mobile: la URL del gateway, que rutea /presence-socket.
   */
  presenceSocketUrl?: string;
  /** Opciones extra para los sockets (ej: transports: ['websocket'] en React Native). */
  socketOptions?: Partial<ManagerOptions & SocketOptions>;
}

let config: DiscordiaConfig | null = null;

export function configureDiscordia(next: DiscordiaConfig): void {
  if (!next.apiUrl) {
    throw new Error('@discordia/core: apiUrl is required.');
  }
  if (!next.messagingUrl) {
    throw new Error('@discordia/core: messagingUrl is required.');
  }
  config = { ...next };
}

export function getDiscordiaConfig(): DiscordiaConfig {
  if (!config) {
    throw new Error(
      '@discordia/core is not configured. Call configureDiscordia() at app startup (config, storage).',
    );
  }
  return config;
}
