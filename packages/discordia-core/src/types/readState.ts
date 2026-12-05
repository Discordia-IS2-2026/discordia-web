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

/** Conversación de mensajes directos con DMs sin leer (`directs` de GET /read-states). */
export interface UnreadDirect {
  conversationId: string;
  /** Último mensaje de la conversación, de cualquiera de los dos participantes. */
  lastMessageAt: string;
  /** DMs recibidos posteriores al punto de lectura (siempre >= 1). */
  unreadCount: number;
}

export interface ReadStatesResponse {
  servers: UnreadServer[];
  /** Un backend anterior a los DMs no lo manda. */
  directs?: UnreadDirect[];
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
  /**
   * Si se muestra como aviso destacado (toast). `false` en canales o servidores
   * silenciados, con nivel `none` o sin acceso; el contador de menciones cuenta
   * igual. Un backend viejo no lo manda: se trata como `true`.
   */
  notify?: boolean;
}

/** Lo que el estado de no leídos guarda por canal. */
export interface UnreadEntry {
  serverId: string;
  lastMessageId: string;
  lastMessageAt: string;
  /** Menciones sin leer en el canal. */
  mentionCount: number;
}

/** Socket de notificaciones: DM nuevo para el usuario (nunca le llega al remitente). */
export interface DmActivityEvent {
  conversationId: string;
  senderId: string;
  /** timeuuid del mensaje. */
  messageId: string;
  /** createdAt del mensaje (ISO 8601). */
  createdAt: string;
}

/**
 * Socket de notificaciones: el punto de lectura del usuario en una conversación
 * avanzó (ack de DM o un DM propio, en esta u otra pestaña/dispositivo).
 */
export interface DmReadStateUpdatedEvent {
  conversationId: string;
  lastReadAt: string;
  /** DMs que siguen sin leer en la conversación. */
  unreadCount: number;
}

/** Ítem del centro de notificaciones (GET /read-states/history). Sin contenido ni nombres. */
export type NotificationHistoryItem =
  | {
      /** `mention:<messageId>`: estable y único entre tipos. */
      id: string;
      type: 'mention';
      createdAt: string;
      /** Según el punto de lectura del canal (ack, ack-all, ingreso al servidor). */
      read: boolean;
      serverId: string;
      channelId: string;
      messageId: string;
      authorId: string;
    }
  | {
      /** `dm:<messageId>`. */
      id: string;
      type: 'dm';
      createdAt: string;
      /** Según el punto de lectura de la conversación (ack de DM, ack-all). */
      read: boolean;
      conversationId: string;
      messageId: string;
      senderId: string;
    };

/**
 * Aviso de transferencia de propiedad del historial. Solo llega si se pide con
 * `types` (ver NotificationHistoryParams): un cliente que no lo pide no lo recibe.
 */
export interface OwnershipHistoryItem {
  /** `ownership:<transferId>`. */
  id: string;
  type: 'ownership';
  /** request: me pidieron que acepte. accepted / rejected: el resultado de una que pedí. */
  kind: 'request' | 'accepted' | 'rejected';
  /** Cuándo se pidió (request) o se resolvió (resultado). */
  createdAt: string;
  read: boolean;
  serverId: string;
  transferId: string;
  /** request: el dueño que la pidió. Resultado: el destinatario. */
  actorId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  resolvedAt: string | null;
}

/** Cualquier ítem que puede devolver el historial según `types`. */
export type AnyNotificationHistoryItem = NotificationHistoryItem | OwnershipHistoryItem;

export type NotificationHistoryType = AnyNotificationHistoryItem['type'];

/** Menciones, DMs y avisos de transferencia (lo que pide la web). */
export const NOTIFICATION_HISTORY_ALL_TYPES: readonly NotificationHistoryType[] = [
  'mention',
  'dm',
  'ownership',
];

/** GET /read-states/history: del más nuevo al más viejo; nextCursor null en la última página. */
export interface NotificationHistoryResponse<
  Item extends AnyNotificationHistoryItem = NotificationHistoryItem,
> {
  items: Item[];
  nextCursor: string | null;
}

export interface NotificationHistoryParams {
  /** 1 a 50; el backend usa 20 si no se manda. */
  limit?: number;
  /** nextCursor de la página anterior (opaco). */
  cursor?: string | null;
  /**
   * Tipos de ítem. Sin él, menciones y DMs (como siempre); con 'ownership' también
   * los avisos de transferencia. Mandar el mismo en todas las páginas.
   */
  types?: readonly NotificationHistoryType[];
}

/** GET /read-states/ownership-transfers: avisos de transferencia sin leer. */
export interface OwnershipTransfersReadState {
  unreadCount: number;
}
