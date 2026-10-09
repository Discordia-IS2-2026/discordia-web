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
      type: 'direct.message.created' | 'direct.message.updated' | 'direct.message.deleted';
      message: DirectMessage;
    }
  | {
      type: 'direct.reaction.added' | 'direct.reaction.removed';
      messageId: string;
      userId: string;
      emoji: string;
      reactions: Reaction[];
    }
);
