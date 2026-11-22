export type HistoryDirection = 'before' | 'after';

/**
 * Cita del mensaje al que responde otro (solo canales). La resuelve messaging al
 * leer, así que refleja ediciones y borrados del original.
 */
export interface MessageReply {
  messageId: string;
  /** null solo si el original ya no existe. */
  authorId: string | null;
  /** Extracto del original (hasta 200 caracteres); '' si está borrado. */
  content: string;
  /** Menciones del original, para mostrar `@Nombre` en el extracto. */
  mentions: string[];
  /** El original se borró: se muestra "Mensaje original eliminado". */
  deleted: boolean;
}

/** Archivo adjunto a un mensaje (lo guarda discordia-media; tipo y tamaño reales). */
export interface MessageAttachment {
  /** URL pública de lectura. */
  url: string;
  /** Nombre original, para mostrarlo y descargarlo. */
  name: string;
  contentType: string;
  sizeBytes: number;
}

/** Lo que manda el cliente al enviar: la URL que devolvió media y el nombre del archivo. */
export interface AttachmentRef {
  url: string;
  name: string;
}

export interface Message {
  messageId: string;
  channelId: string;
  authorId: string;
  content: string;
  /** userIds mencionados (`<@userId>` en `content`); resueltos y validados por el backend. */
  mentions: string[];
  /**
   * roleIds mencionados (`<@&roleId>` en `content`); validados por el backend (CA2).
   * `mentions` ya incluye a los miembros expandidos de estos roles. Puede faltar
   * en mensajes directos o contra un backend viejo.
   */
  mentionedRoles?: string[];
  /**
   * `true` si el backend aceptó `@everyone` (CA3). `mentions` ya incluye a todos
   * los miembros expandidos; este flag sirve para renderizar el chip `@everyone`.
   * Puede faltar en mensajes directos o contra un backend viejo.
   */
  mentionsEveryone?: boolean;
  /** Mensaje al que responde, o null/ausente si no es una respuesta. */
  replyTo?: MessageReply | null;
  /** Archivos adjuntos; [] o ausente si no tiene (o contra un backend viejo). */
  attachments?: MessageAttachment[];
  edited: boolean;
  deleted: boolean;
  createdAt: string;
  reactionsCount: number;
  clientMsgId?: string;
}

export interface MessagePage {
  items: Message[];
  nextCursor: string | null;
  prevCursor: string | null;
}

export interface Reaction {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface MessageReactions {
  channelId: string;
  reactions: Reaction[];
}

export interface GetHistoryParams {
  limit?: number;
  cursor?: string | null;
  direction?: HistoryDirection;
  around?: string;
}

export interface SendMessageInput {
  clientMsgId: string;
  content: string;
  /** Responder a ese mensaje del mismo canal. */
  replyToMessageId?: string | null;
  /** Mencionar al autor del mensaje respondido (default del backend: true). */
  mentionReplied?: boolean;
  /** Adjuntos ya subidos a media. Con al menos uno, `content` puede ser ''. */
  attachments?: AttachmentRef[];
}

export type MessageEventType = 'message.created' | 'message.updated' | 'message.deleted';

export interface MessageEvent {
  eventId: string;
  type: MessageEventType;
  channelId: string;
  bucket: number;
  messageId: string;
  authorId: string;
  content: string;
  /**
   * userIds mencionados. Solo viaja en `message.created`; en `message.updated` y
   * `message.deleted` se omite y se conserva (o se limpia si el mensaje fue borrado).
   */
  mentions?: string[];
  /**
   * roleIds mencionados (`<@&roleId>`). Solo viaja en `message.created`, junto con
   * `mentions`; en updated/deleted se omite y se conserva (o se limpia al borrar).
   */
  mentionedRoles?: string[];
  /**
   * `true` si el backend aceptó `@everyone` (CA3). Solo viaja en `message.created`;
   * en updated/deleted se omite y se conserva (o se limpia al borrar).
   */
  mentionsEveryone?: boolean;
  /** Cita del mensaje respondido. Solo viaja en `message.created`. */
  replyTo?: MessageReply | null;
  /** Adjuntos del mensaje. Solo viaja en `message.created`. */
  attachments?: MessageAttachment[];
  edited: boolean;
  deleted: boolean;
  createdAt: string;
  clientMsgId?: string;
}

export type ReactionEventType = 'reaction.added' | 'reaction.removed';

export interface ReactionEvent {
  eventId: string;
  type: ReactionEventType;
  channelId: string;
  messageId: string;
  emoji: string;
  userId: string;
}

export interface MessageSearchFilters {
  q?: string;
  authorId?: string;
}

export interface MessageSearchResult {
  messageId: string;
  channelId: string;
  authorId: string;
  content: string;
  edited: boolean;
  createdAt: string;
}

export interface MessageSearchPage {
  items: MessageSearchResult[];
  nextCursor: string | null;
}
