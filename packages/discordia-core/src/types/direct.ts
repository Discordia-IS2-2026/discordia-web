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
  | {
      type: 'dm.pinned';
      messageId: string;
      /** Quién lo fijó. */
      userId: string;
      pinnedAt: string;
      message: DirectMessage;
      /** Aviso "X fijó un mensaje" que quedó en el chat (null si no se pudo crear). */
      systemMessage: DirectMessage | null;
    }
  | {
      type: 'dm.unpinned';
      messageId: string;
      userId: string;
    }
);

/** Mensaje fijado de un chat privado (`GET /direct-conversations/{id}/pins`). */
export interface DirectPinnedMessage {
  messageId: string;
  pinnedBy: string;
  pinnedAt: string;
  message: DirectMessage;
}

export interface DirectPinnedMessagesResponse {
  conversationId: string;
  items: DirectPinnedMessage[];
}

export interface DirectPinResponse extends DirectPinnedMessage {
  conversationId: string;
  systemMessage: DirectMessage | null;
}
