import { getAuthHeaders } from './authHeaders';
import { apiClient } from './client';
import type {
  DirectConversation,
  DirectConversationsPage,
  DirectMessage,
  DirectMessagePage,
  DirectMessageReactions,
  DirectPinnedMessagesResponse,
  DirectPinResponse,
} from '../types/direct';
import type { ForwardMessageInput, GetHistoryParams, SendMessageInput } from '../types/message';

const conversationPath = (id: string) => `/direct-conversations/${encodeURIComponent(id)}`;
const messagePath = (conversationId: string, messageId: string) =>
  `${conversationPath(conversationId)}/messages/${encodeURIComponent(messageId)}`;
const blockPath = (userId: string) => `/direct-messages/blocks/${encodeURIComponent(userId)}`;

export const directMessagesApi = {
  getBlock: (userId: string, signal?: AbortSignal) =>
    apiClient.get<{ blocked: boolean; canSend: boolean }>(blockPath(userId), {
      headers: getAuthHeaders(),
      signal,
    }),
  block: (userId: string, signal?: AbortSignal) =>
    apiClient.put<void>(blockPath(userId), undefined, { headers: getAuthHeaders(), signal }),
  unblock: (userId: string, signal?: AbortSignal) =>
    apiClient.delete<void>(blockPath(userId), { headers: getAuthHeaders(), signal }),
  list: (cursor?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ limit: '50' });
    if (cursor) query.set('cursor', cursor);
    return apiClient.get<DirectConversationsPage>(`/direct-conversations?${query}`, {
      headers: getAuthHeaders(),
      signal,
    });
  },
  getConversation: (id: string, signal?: AbortSignal) =>
    apiClient.get<DirectConversation>(conversationPath(id), { headers: getAuthHeaders(), signal }),
  // All sends use the recipient, including replies in an existing conversation.
  send: (recipientId: string, input: SendMessageInput) =>
    apiClient.post<DirectMessage>(
      '/direct-messages',
      { recipientId, ...input },
      { headers: getAuthHeaders() },
    ),
  /** Reenvía un mensaje (de un canal o un chat privado) a este usuario. */
  forward: (recipientId: string, input: ForwardMessageInput) =>
    apiClient.post<DirectMessage>(
      '/direct-messages',
      { recipientId, ...input },
      { headers: getAuthHeaders() },
    ),
  getHistory: (id: string, params: GetHistoryParams = {}, signal?: AbortSignal) => {
    const query = new URLSearchParams({
      limit: String(params.limit ?? 50),
      direction: params.direction ?? 'before',
    });
    if (params.cursor) query.set('cursor', params.cursor);
    return apiClient.get<DirectMessagePage>(`${conversationPath(id)}/messages?${query}`, {
      headers: getAuthHeaders(),
      signal,
    });
  },
  edit: (conversationId: string, messageId: string, content: string) =>
    apiClient.patch<DirectMessage>(
      messagePath(conversationId, messageId),
      { content },
      { headers: getAuthHeaders() },
    ),
  remove: (conversationId: string, messageId: string) =>
    apiClient.delete<void>(messagePath(conversationId, messageId), { headers: getAuthHeaders() }),
  getReactions: (conversationId: string, messageId: string) =>
    apiClient.get<DirectMessageReactions>(`${messagePath(conversationId, messageId)}/reactions`, {
      headers: getAuthHeaders(),
    }),
  addReaction: (conversationId: string, messageId: string, emoji: string) =>
    apiClient.put<void>(
      `${messagePath(conversationId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      undefined,
      { headers: getAuthHeaders() },
    ),
  listPins: (conversationId: string, signal?: AbortSignal) =>
    apiClient.get<DirectPinnedMessagesResponse>(`${conversationPath(conversationId)}/pins`, {
      headers: getAuthHeaders(),
      signal,
    }),
  /** Cualquiera de los dos participantes. Si ya estaba fijado devuelve el fijado original. */
  pin: (conversationId: string, messageId: string) =>
    apiClient.put<DirectPinResponse>(
      `${conversationPath(conversationId)}/pins/${encodeURIComponent(messageId)}`,
      undefined,
      { headers: getAuthHeaders() },
    ),
  unpin: (conversationId: string, messageId: string) =>
    apiClient.delete<void>(
      `${conversationPath(conversationId)}/pins/${encodeURIComponent(messageId)}`,
      { headers: getAuthHeaders() },
    ),
  removeReaction: (conversationId: string, messageId: string, emoji: string) =>
    apiClient.delete<void>(
      `${messagePath(conversationId, messageId)}/reactions/${encodeURIComponent(emoji)}`,
      { headers: getAuthHeaders() },
    ),
};
