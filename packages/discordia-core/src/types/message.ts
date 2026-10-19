export type HistoryDirection = 'before' | 'after';

export interface Message {
  messageId: string;
  channelId: string;
  authorId: string;
  content: string;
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
