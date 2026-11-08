import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { CallResponse, CallWithAccess, CurrentCallResponse } from '../types/call';

// Cliente REST de las llamadas privadas de discordia-voice. Va por el gateway (/voice/calls/...).
const callPath = (callId: string) => `/voice/calls/${encodeURIComponent(callId)}`;

export const callsApi = {
  /** Inicia una llamada desde una conversacion directa. El otro usuario recibe call:incoming. */
  start: (conversationId: string) =>
    apiClient.post<CallWithAccess>(
      '/voice/calls',
      { conversationId },
      { headers: getAuthHeaders() },
    ),

  /** El destinatario atiende. Idempotente. */
  accept: (callId: string) =>
    apiClient.post<CallWithAccess>(`${callPath(callId)}/accept`, undefined, {
      headers: getAuthHeaders(),
    }),

  /** El destinatario rechaza. Idempotente. */
  reject: (callId: string) =>
    apiClient.post<CallResponse>(`${callPath(callId)}/reject`, undefined, {
      headers: getAuthHeaders(),
    }),

  /** Cortar (o cancelar mientras suena). Termina la llamada para los dos. Idempotente. */
  end: (callId: string) =>
    apiClient.post<CallResponse>(`${callPath(callId)}/end`, undefined, {
      headers: getAuthHeaders(),
    }),

  /** Token nuevo para volver al audio de una llamada en curso (recarga de pagina). */
  access: (callId: string) =>
    apiClient.post<CallWithAccess>(`${callPath(callId)}/access`, undefined, {
      headers: getAuthHeaders(),
    }),

  /** Llamada en curso del usuario (sonando o activa), o null. */
  current: (signal?: AbortSignal) =>
    apiClient.get<CurrentCallResponse>('/voice/calls/current', {
      headers: getAuthHeaders(),
      signal,
    }),
};
