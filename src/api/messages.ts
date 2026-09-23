import { getDemoAuthHeaders } from './demoAuth';
import { messagingClient } from './messagingClient';
import type {
  GetHistoryParams,
  Message,
  MessagePage,
  MessageReactions,
  SendMessageInput,
} from '../types/message';

const channelMessagesPath = (channelId: string): string =>
  `/channels/${encodeURIComponent(channelId)}/messages`;

const messagePath = (channelId: string, messageId: string): string =>
  `${channelMessagesPath(channelId)}/${encodeURIComponent(messageId)}`;

const buildHistoryQuery = ({ limit, cursor, direction }: GetHistoryParams): string => {
  const params = new URLSearchParams();

  if (limit !== undefined) {
    params.set('limit', String(limit));
  }
  if (cursor) {
    params.set('cursor', cursor);
  }
  if (direction) {
    params.set('direction', direction);
  }

  const query = params.toString();
  return query ? `?${query}` : '';
};

export const messagesApi = {
  getHistory: (channelId: string, params: GetHistoryParams = {}, signal?: AbortSignal) =>
    messagingClient.get<MessagePage>(
      `${channelMessagesPath(channelId)}${buildHistoryQuery(params)}`,
      {
        headers: getDemoAuthHeaders(),
        signal,
      },
    ),

  send: (channelId: string, input: SendMessageInput) =>
    messagingClient.post<Message>(channelMessagesPath(channelId), input, {
      headers: getDemoAuthHeaders(),
    }),

  edit: (channelId: string, messageId: string, content: string) =>
    messagingClient.patch<Message>(
      messagePath(channelId, messageId),
      { content },
      { headers: getDemoAuthHeaders() },
    ),

  remove: (channelId: string, messageId: string) =>
    messagingClient.delete<void>(messagePath(channelId, messageId), {
      headers: getDemoAuthHeaders(),
    }),

  addReaction: (channelId: string, messageId: string, emoji: string) =>
    messagingClient.put<void>(
      `${messagePath(channelId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      undefined,
      { headers: getDemoAuthHeaders() },
    ),

  removeReaction: (channelId: string, messageId: string, emoji: string) =>
    messagingClient.delete<void>(
      `${messagePath(channelId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      { headers: getDemoAuthHeaders() },
    ),

  getReactions: (messageId: string, signal?: AbortSignal) =>
    messagingClient.get<MessageReactions>(`/messages/${encodeURIComponent(messageId)}/reactions`, {
      headers: getDemoAuthHeaders(),
      signal,
    }),
};
