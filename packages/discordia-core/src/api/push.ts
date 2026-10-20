import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { PushPreferences, PushSubscriptionBody, VapidPublicKeyResponse } from '../types/push';

/** Notificaciones push de discordia-notifications a través del gateway (/push). */
export const pushApi = {
  /** 404 si el push está deshabilitado en el servidor (sin claves VAPID). */
  getVapidPublicKey: (signal?: AbortSignal) =>
    apiClient.get<VapidPublicKeyResponse>('/push/vapid-public-key', {
      headers: getAuthHeaders(),
      signal,
    }),

  /** Upsert por endpoint: si el navegador ya estaba registrado por otro usuario, pasa a este. */
  subscribe: (subscription: PushSubscriptionBody) =>
    apiClient.post<void>('/push/subscriptions', subscription, { headers: getAuthHeaders() }),

  /** Idempotente: 204 aunque no existiera. */
  unsubscribe: (endpoint: string) =>
    apiClient.delete<void>('/push/subscriptions', {
      body: { endpoint },
      headers: getAuthHeaders(),
    }),

  getPreferences: (signal?: AbortSignal) =>
    apiClient.get<PushPreferences>('/push/preferences', { headers: getAuthHeaders(), signal }),

  /** Con enabled = false no se manda ningún push; no cambia los no leídos. */
  setPreferences: (preferences: PushPreferences) =>
    apiClient.put<PushPreferences>('/push/preferences', preferences, {
      headers: getAuthHeaders(),
    }),
};
