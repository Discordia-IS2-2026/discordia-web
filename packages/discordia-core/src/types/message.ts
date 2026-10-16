export type HistoryDirection = 'before' | 'after';

export interface Message {
  messageId: string;
  channelId: string;
  authorId: string;
  content: string;
  /** userIds mencionados (`<@userId>` en `content`); resueltos y validados por el backend. */
  mentions: string[];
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
