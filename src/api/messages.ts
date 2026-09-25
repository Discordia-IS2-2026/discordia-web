import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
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
    apiClient.get<MessagePage>(
      `${channelMessagesPath(channelId)}${buildHistoryQuery(params)}`,
      {
        headers: getAuthHeaders(),
        signal,
      },
    ),

  send: (channelId: string, input: SendMessageInput) =>
    apiClient.post<Message>(channelMessagesPath(channelId), input, {
      headers: getAuthHeaders(),
    }),

  edit: (channelId: string, messageId: string, content: string) =>
    apiClient.patch<Message>(
      messagePath(channelId, messageId),
      { content },
      { headers: getAuthHeaders() },
    ),

  remove: (channelId: string, messageId: string) =>
    apiClient.delete<void>(messagePath(channelId, messageId), {
      headers: getAuthHeaders(),
    }),

  addReaction: (channelId: string, messageId: string, emoji: string) =>
    apiClient.put<void>(
      `${messagePath(channelId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      undefined,
      { headers: getAuthHeaders() },
    ),

  removeReaction: (channelId: string, messageId: string, emoji: string) =>
    apiClient.delete<void>(
      `${messagePath(channelId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      { headers: getAuthHeaders() },
    ),

  getReactions: (messageId: string, signal?: AbortSignal) =>
    apiClient.get<MessageReactions>(`/messages/${encodeURIComponent(messageId)}/reactions`, {
      headers: getAuthHeaders(),
      signal,
    }),
};
