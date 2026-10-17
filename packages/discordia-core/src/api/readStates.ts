import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { ReadStatesResponse } from '../types/readState';

/** discordia-notifications a través del gateway (/read-states). */
export const readStatesApi = {
  /** Solo los canales SIN LEER, agrupados por servidor. */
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

  ackAll: () =>
    apiClient.post<void>('/read-states/ack-all', undefined, {
      headers: getAuthHeaders(),
    }),
};
