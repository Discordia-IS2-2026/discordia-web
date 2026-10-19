/** Canal sin leer tal como lo devuelve GET /read-states. */
export interface UnreadChannel {
  channelId: string;
  /** timeuuid del último mensaje del canal. */
  lastMessageId: string;
  lastMessageAt: string;
  /** Menciones al usuario en el canal posteriores a su punto de lectura. */
  mentionCount: number;
}

export interface UnreadServer {
  serverId: string;
  channels: UnreadChannel[];
}

export interface ReadStatesResponse {
  servers: UnreadServer[];
}

/** Socket de notificaciones: hubo un mensaje nuevo en un canal de un servidor del usuario. */
export interface ChannelActivityEvent {
  serverId: string;
  channelId: string;
  lastMessageId: string;
  lastMessageAt: string;
  authorId: string;
}

/**
 * Socket de notificaciones: el usuario leyó un canal o todo (en esta u otra
 * pestaña/dispositivo). Tras un ack de canal trae `mentionCount` (las menciones
 * que siguen sin leer); tras un ack-all, no: todas quedan en 0.
 */
export type ReadStateUpdatedEvent =
  { channelId: string; lastReadAt: string; mentionCount?: number } | { readAllAt: string };

/** Socket de notificaciones: mencionaron al usuario (nunca le llega al autor). */
export interface MentionReceivedEvent {
  serverId: string;
  channelId: string;
  messageId: string;
  authorId: string;
  /** createdAt del mensaje (ISO 8601). */
  createdAt: string;
}

/** Lo que el estado de no leídos guarda por canal. */
export interface UnreadEntry {
  serverId: string;
  lastMessageId: string;
  lastMessageAt: string;
  /** Menciones sin leer en el canal. */
  mentionCount: number;
}
