export type HistoryDirection = 'before' | 'after';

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
