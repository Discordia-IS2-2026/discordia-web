import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  AnyNotificationHistoryItem,
  NotificationHistoryItem,
  NotificationHistoryParams,
  NotificationHistoryResponse,
  OwnershipTransfersReadState,
  ReadStatesResponse,
} from '../types/readState';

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

  /**
   * Centro de notificaciones: menciones y DMs recibidos en los últimos días (30 por
   * defecto en el backend), paginados por cursor. Con `types` que incluya
   * 'ownership', también los avisos de transferencia (`Item` dice qué se espera).
   */
  history: <Item extends AnyNotificationHistoryItem = NotificationHistoryItem>(
    { limit, cursor, types }: NotificationHistoryParams = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams();
    if (limit !== undefined) query.set('limit', String(limit));
    if (cursor) query.set('cursor', cursor);
    if (types && types.length > 0) query.set('types', types.join(','));
    const search = query.toString() ? `?${query}` : '';
    return apiClient.get<NotificationHistoryResponse<Item>>(`/read-states/history${search}`, {
      headers: getAuthHeaders(),
      signal,
    });
  },

  /** Avisos de transferencia de propiedad sin leer (el punto de la campana). */
  ownershipTransfers: (signal?: AbortSignal) =>
    apiClient.get<OwnershipTransfersReadState>('/read-states/ownership-transfers', {
      headers: getAuthHeaders(),
      signal,
    }),

  /** Marca leídos los avisos de transferencia. No cambia ninguna transferencia. */
  ackOwnershipTransfers: () =>
    apiClient.post<void>('/read-states/ownership-transfers/ack', undefined, {
      headers: getAuthHeaders(),
    }),

  ackAll: () =>
    apiClient.post<void>('/read-states/ack-all', undefined, {
      headers: getAuthHeaders(),
    }),
};
