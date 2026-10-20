import type { Message, Reaction } from './message';

export interface DirectConversation {
  conversationId: string;
  participantIds: [string, string];
  createdAt: string;
}

export interface DirectConversationsPage {
  items: DirectConversation[];
  nextCursor: string | null;
}

export type DirectMessage = Omit<Message, 'channelId'> & { conversationId: string };

export interface DirectMessagePage {
  items: DirectMessage[];
  nextCursor: string | null;
  prevCursor: string | null;
}

export interface DirectMessageReactions {
  conversationId: string;
  reactions: Reaction[];
}

export type DirectEvent = { eventId: string; conversation: DirectConversation } & (
  | {
      type: 'dm.created' | 'dm.updated' | 'dm.deleted';
      message: DirectMessage;
    }
  | {
      type: 'dm.reaction.added' | 'dm.reaction.removed';
      messageId: string;
      userId: string;
      emoji: string;
      reactions: Reaction[];
    }
);
