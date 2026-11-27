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
  /**
   * `'gif'`: GIF de GIPHY. `url` es el MP4 de GIPHY (no está en media) y se
   * muestra en loop, sin controles. Ausente en un archivo subido.
   */
  kind?: 'gif';
  provider?: 'giphy';
  /** id de GIPHY. */
  providerId?: string;
  /** Cuadro fijo: poster del video y vista con "reducir movimiento". */
  stillUrl?: string;
  /** GIF animado de 200 px de alto (mobile: Image anima GIFs, no reproduce MP4). */
  gifUrl?: string;
  width?: number;
  height?: number;
}

/**
 * Vista previa de un link del mensaje (tarjeta con OpenGraph). La arma el backend
 * en segundo plano: llega después del envío, por `message.updated` / `dm.updated`.
 */
export interface MessageEmbed {
  /** `'image'`: la URL es directamente una imagen (solo se muestra la imagen). */
  type: 'link' | 'image';
  /** La URL tal como está en el mensaje: la que se abre al tocar la tarjeta. */
  url: string;
  siteName?: string;
  title?: string;
  description?: string;
  image?: { url: string; width?: number; height?: number };
}

/** Un GIF de la búsqueda (GET /gifs/search y /gifs/trending). */
export interface Gif {
  /** id de GIPHY: lo que se manda al enviar (`gif: { id }`). */
  id: string;
  title: string;
  /** MP4 original (el que queda en el mensaje). */
  url: string;
  /** MP4 chico (200 px de alto) para la grilla del picker. */
  previewUrl: string;
  stillUrl: string;
  /** GIF animado de 200 px de alto (lo que muestra mobile en el mensaje). */
  gifUrl: string;
  /** GIF animado de 100 px de alto (grilla del picker de mobile). */
  previewGifUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface GifPage {
  results: Gif[];
  /** offset de la página siguiente, o null si no hay más. */
  next: number | null;
}

/** Lo que manda el cliente al enviar: la URL que devolvió media y el nombre del archivo. */
export interface AttachmentRef {
  url: string;
  name: string;
}

/**
 * Botón de un mensaje (solo los pone un bot, p. ej. el reproductor del bot de
 * música). Tocarlo llama a `messagesApi.pressComponent`; el bot decide qué hacer.
 */
export interface MessageComponent {
  type: 'button';
  id: string;
  /** Texto accesible (y visible si no hay emoji). */
  label: string;
  emoji?: string;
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
  /** Eliminado por alguien que no es el autor. Ausente si lo eliminó el autor (y en DMs). */
  byModerator?: boolean;
  /** Fijado en el canal. Lo trae el historial; ausente equivale a `false`. */
  pinned?: boolean;
  /**
   * Aviso del sistema ("X fijó un mensaje"): no tiene texto propio; `authorId` es
   * quien hizo la acción. Ausente en los mensajes comunes.
   */
  system?: SystemMessageInfo;
  /**
   * Mensaje reenviado: texto y adjuntos son una copia del original. Ausente en los
   * mensajes comunes (y en los borrados).
   */
  forwarded?: ForwardedInfo;
  /** Vistas previas de los links del texto; ausente si no tiene (o todavía no llegaron). */
  embeds?: MessageEmbed[];
  /** Botones (de un bot); ausente si no tiene. */
  components?: MessageComponent[];
  createdAt: string;
  reactionsCount: number;
  clientMsgId?: string;
}

/**
 * De dónde viene un mensaje reenviado. Los nombres se guardan al reenviar (quien lo
 * recibe puede no estar en ese servidor) y pueden faltar contra un backend viejo.
 */
export interface ForwardSource {
  serverId?: string;
  serverName?: string;
  channelId: string;
  channelName?: string;
  messageId: string;
}

export interface ForwardedInfo {
  /**
   * null si quien reenvió eligió no mostrar el origen, o si el original es de un
   * chat privado (el origen de un DM nunca se muestra).
   */
  source: ForwardSource | null;
}

/** Lo que manda el cliente para reenviar (en lugar de `content`). */
export interface ForwardMessageInput {
  clientMsgId: string;
  forward: {
    messageId: string;
    /** Dónde está el original: un canal... */
    channelId?: string;
    /** ...o un chat privado (exactamente uno de los dos). */
    conversationId?: string;
    /** Mostrar de qué servidor y canal viene. El backend lo ignora si el original es de un DM. */
    showSource: boolean;
  };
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
  /** GIF de GIPHY, en lugar de adjuntos. Con él, `content` puede ser ''. */
  gif?: { id: string };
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
  /** Marca de reenvío. Solo viaja en `message.created` (si es un reenvío). */
  forwarded?: ForwardedInfo;
  /**
   * Vistas previas de los links. Solo en el `message.updated` que manda el backend
   * cuando cambiaron (`[]`: ya no hay); ausente, se conservan las que había.
   */
  embeds?: MessageEmbed[];
  /** Botones: en `message.created` y en el `message.updated` que los cambia (`[]`: se sacaron). */
  components?: MessageComponent[];
  edited: boolean;
  deleted: boolean;
  /** Solo en `message.deleted`: quién lo eliminó (`authorId` es siempre el autor). */
  deletedBy?: string;
  /** Solo en `message.deleted`: lo eliminó alguien que no es el autor. */
  byModerator?: boolean;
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

/** Pestaña de la galería multimedia del servidor (GET /messages/media). Sin GIFs. */
export type ServerMediaKind = 'image' | 'video' | 'file';

/** Un adjunto de la galería: uno por archivo (un mensaje con 3 fotos da 3). */
export interface ServerMediaItem {
  messageId: string;
  channelId: string;
  authorId: string;
  createdAt: string;
  attachment: MessageAttachment;
}

export interface ServerMediaPage {
  items: ServerMediaItem[];
  nextCursor: string | null;
}
