/** Canal sin leer tal como lo devuelve GET /read-states. */
export interface UnreadChannel {
  channelId: string;
  /** timeuuid del último mensaje del canal. */
  lastMessageId: string;
  lastMessageAt: string;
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

/** Socket de notificaciones: el usuario leyó un canal o todo (en esta u otra pestaña/dispositivo). */
export type ReadStateUpdatedEvent =
  { channelId: string; lastReadAt: string } | { readAllAt: string };

/** Lo que el estado de no leídos guarda por canal. */
export interface UnreadEntry {
  serverId: string;
  lastMessageId: string;
  lastMessageAt: string;
}
