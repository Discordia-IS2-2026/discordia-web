import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  GetHistoryParams,
  Message,
  MessagePage,
  MessageReactions,
  ForwardMessageInput,
  PinnedMessagesResponse,
  PinResponse,
  PollResponse,
  SendMessageInput,
  MessageSearchFilters,
  MessageSearchPage,
  ServerMediaKind,
  ServerMediaPage,
} from '../types/message';

const channelMessagesPath = (channelId: string): string =>
  `/channels/${encodeURIComponent(channelId)}/messages`;

const messagePath = (channelId: string, messageId: string): string =>
  `${channelMessagesPath(channelId)}/${encodeURIComponent(messageId)}`;

const buildHistoryQuery = ({ limit, cursor, direction, around }: GetHistoryParams): string => {
  const params: string[] = [];

  if (limit !== undefined) {
    params.push(`limit=${encodeURIComponent(String(limit))}`);
  }
  if (cursor) {
    params.push(`cursor=${encodeURIComponent(cursor)}`);
  }
  if (direction) {
    params.push(`direction=${encodeURIComponent(direction)}`);
  }
  if (around) {
    params.push(`around=${encodeURIComponent(around)}`);
  }

  return params.length > 0 ? `?${params.join('&')}` : '';
};

export const messagesApi = {
  search: (
    serverId: string,
    params: MessageSearchFilters & { cursor?: string; limit?: number },
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams({ serverId });
    if (params.q?.trim()) query.set('q', params.q.trim());
    if (params.authorId) query.set('authorId', params.authorId);
    if (params.cursor) query.set('cursor', params.cursor);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    return apiClient.get<MessageSearchPage>(`/messages/search?${query}`, {
      headers: getAuthHeaders(),
      signal,
    });
  },
  /** Galería multimedia del servidor: adjuntos de una pestaña, del más nuevo al más viejo. */
  listServerMedia: (
    serverId: string,
    params: { kind: ServerMediaKind; cursor?: string; limit?: number },
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams({ serverId, kind: params.kind });
    if (params.cursor) query.set('cursor', params.cursor);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    return apiClient.get<ServerMediaPage>(`/messages/media?${query}`, {
      headers: getAuthHeaders(),
      signal,
    });
  },
  getHistory: (channelId: string, params: GetHistoryParams = {}, signal?: AbortSignal) =>
    apiClient.get<MessagePage>(`${channelMessagesPath(channelId)}${buildHistoryQuery(params)}`, {
      headers: getAuthHeaders(),
      signal,
    }),

  send: (channelId: string, input: SendMessageInput) =>
    apiClient.post<Message>(channelMessagesPath(channelId), input, {
      headers: getAuthHeaders(),
    }),

  /** Reenvía un mensaje (de un canal o un chat privado) a este canal. */
  forward: (channelId: string, input: ForwardMessageInput) =>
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

  votePoll: (channelId: string, messageId: string, answerIds: number[]) =>
    apiClient.put<PollResponse>(
      `${messagePath(channelId, messageId)}/poll/votes`,
      { answerIds },
      { headers: getAuthHeaders() },
    ),

  removePollVote: (channelId: string, messageId: string) =>
    apiClient.delete<PollResponse>(`${messagePath(channelId, messageId)}/poll/votes`, {
      headers: getAuthHeaders(),
    }),

  /** Toca un botón del mensaje: el bot que lo puso recibe el aviso (202, sin cuerpo útil). */
  pressComponent: (channelId: string, messageId: string, componentId: string) =>
    apiClient.post<void>(
      `${messagePath(channelId, messageId)}/interactions`,
      { componentId },
      { headers: getAuthHeaders() },
    ),

  endPoll: (channelId: string, messageId: string) =>
    apiClient.post<PollResponse>(`${messagePath(channelId, messageId)}/poll/end`, undefined, {
      headers: getAuthHeaders(),
    }),

  listPins: (channelId: string, signal?: AbortSignal) =>
    apiClient.get<PinnedMessagesResponse>(`/channels/${encodeURIComponent(channelId)}/pins`, {
      headers: getAuthHeaders(),
      signal,
    }),

  /** Requiere PIN_MESSAGES. Si ya estaba fijado devuelve el fijado original. */
  pin: (channelId: string, messageId: string) =>
    apiClient.put<PinResponse>(
      `/channels/${encodeURIComponent(channelId)}/pins/${encodeURIComponent(messageId)}`,
      undefined,
      { headers: getAuthHeaders() },
    ),

  unpin: (channelId: string, messageId: string) =>
    apiClient.delete<void>(
      `/channels/${encodeURIComponent(channelId)}/pins/${encodeURIComponent(messageId)}`,
      { headers: getAuthHeaders() },
    ),

  getReactions: (messageId: string, signal?: AbortSignal) =>
    apiClient.get<MessageReactions>(`/messages/${encodeURIComponent(messageId)}/reactions`, {
      headers: getAuthHeaders(),
      signal,
    }),
};
