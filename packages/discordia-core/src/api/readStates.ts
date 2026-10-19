import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { ReadStatesResponse } from '../types/readState';

/** discordia-notifications a través del gateway (/read-states). */
export const readStatesApi = {
  /** Solo los canales SIN LEER, agrupados por servidor, y las conversaciones de DM sin leer. */
  list: (signal?: AbortSignal) =>
    apiClient.get<ReadStatesResponse>('/read-states', {
      headers: getAuthHeaders(),
      signal,
    }),

  /** lastMessageId: messageId (timeuuid) del último mensaje visto. Nunca el reloj del cliente. */
  ack: (channelId: string, lastMessageId: string) =>
    apiClient.post<void>(
      `/read-states/${encodeURIComponent(channelId)}/ack`,
      { lastMessageId },
      { headers: getAuthHeaders() },
    ),

  /** Ack de una conversación de DM, con el mismo body que el de canal. 404 si no es participante. */
  ackDirect: (conversationId: string, lastMessageId: string) =>
    apiClient.post<void>(
      `/read-states/directs/${encodeURIComponent(conversationId)}/ack`,
      { lastMessageId },
      { headers: getAuthHeaders() },
    ),

  ackAll: () =>
    apiClient.post<void>('/read-states/ack-all', undefined, {
      headers: getAuthHeaders(),
    }),
};
