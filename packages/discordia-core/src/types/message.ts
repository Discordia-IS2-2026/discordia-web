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

/** Respuesta de una encuesta, con quién la votó. */
export interface PollAnswer {
  /** 1..10, en el orden en que se crearon. */
  answerId: number;
  text: string;
  emoji: string | null;
  voterIds: string[];
}

/** Encuesta de un mensaje de canal (como en Discord). */
export interface Poll {
  question: string;
  answers: PollAnswer[];
  allowMultiselect: boolean;
  expiresAt: string;
  /** Cuándo terminó (la terminó el autor o venció); null si seguía abierta al leerla. */
  endedAt: string | null;
}

/** Duraciones que ofrece Discord, en horas. */
export const POLL_DURATIONS_HOURS = [1, 4, 8, 24, 72, 168, 336] as const;
export type PollDurationHours = (typeof POLL_DURATIONS_HOURS)[number];
export const POLL_QUESTION_MAX = 300;
export const POLL_ANSWER_MAX = 55;
export const POLL_MIN_ANSWERS = 2;
export const POLL_MAX_ANSWERS = 10;

export interface CreatePollInput {
  question: string;
  answers: { text: string; emoji?: string | null }[];
  allowMultiselect?: boolean;
  durationHours?: PollDurationHours;
}

/** Respuesta de votar, quitar el voto o terminar una encuesta. */
export interface PollResponse {
  channelId: string;
  messageId: string;
  poll: Poll;
}

export interface PollEvent extends PollResponse {
  eventId: string;
  type: 'poll.updated';
  /** Quién votó, quitó su voto o la terminó. */
  userId: string;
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
  /** Encuesta del mensaje; ausente si no es una encuesta, null si se borró. */
  poll?: Poll | null;
  /** Archivos adjuntos; [] o ausente si no tiene (o contra un backend viejo). */
  attachments?: MessageAttachment[];
  edited: boolean;
  deleted: boolean;
  /** Fijado en el canal. Lo trae el historial; ausente equivale a `false`. */
  pinned?: boolean;
  /**
   * Aviso del sistema ("X fijó un mensaje"): no tiene texto propio; `authorId` es
   * quien hizo la acción. Ausente en los mensajes comunes.
   */
  system?: SystemMessageInfo;
  createdAt: string;
  reactionsCount: number;
  clientMsgId?: string;
}

export interface SystemMessageInfo {
  type: 'pin';
  /** El mensaje que se fijó. */
  pinnedMessageId: string;
}

/** Tope de mensajes fijados por canal (como en Discord). */
export const MAX_PINNED_MESSAGES = 50;

/** Mensaje fijado de un canal (`GET /channels/{channelId}/pins`). */
export interface PinnedMessage {
  messageId: string;
  /** Quién lo fijó. */
  pinnedBy: string;
  pinnedAt: string;
  message: Message;
}

export interface PinnedMessagesResponse {
  channelId: string;
  /** Del fijado más reciente al más viejo. */
  items: PinnedMessage[];
}

/** Respuesta de fijar: el fijado (el original si ya estaba). */
export interface PinResponse extends PinnedMessage {
  channelId: string;
  /** Aviso "X fijó un mensaje" que quedó en el canal; null si ya estaba fijado o no se pudo crear. */
  systemMessage?: Message | null;
}

export type PinEvent =
  | {
      eventId: string;
      type: 'message.pinned';
      channelId: string;
      messageId: string;
      /** Quién lo fijó. */
      userId: string;
      pinnedAt: string;
      message: Message;
      /** Aviso "X fijó un mensaje" que quedó en el canal (null si no se pudo crear). */
      systemMessage?: Message | null;
    }
  | {
      eventId: string;
      type: 'message.unpinned';
      channelId: string;
      messageId: string;
      /** Quién lo desfijó (o borró el mensaje). */
      userId: string;
    };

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
  /** Crear una encuesta: el backend usa la pregunta como `content`. */
  poll?: CreatePollInput;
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
  /** Encuesta del mensaje. Solo viaja en `message.created` (null si no es una encuesta). */
  poll?: Poll | null;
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
