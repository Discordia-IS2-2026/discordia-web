import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { VoiceJoinResponse, VoiceParticipantsResponse } from '../types/voice';

//Cliente REST de discordia-voice. Va por el gateway, que valida el JWT y
//reenvia; igual que el resto de las APIs, apiClient renueva el token si vence
const channelPath = (channelId: string) => `/voice/channels/${encodeURIComponent(channelId)}`;

export const voiceApi = {
  //Pide permiso para entrar. Devuelve la URL del SFU y el token de acceso
  join: (channelId: string) =>
    apiClient.post<VoiceJoinResponse>(`${channelPath(channelId)}/join`, undefined, {
      headers: getAuthHeaders(),
    }),

  
  //Avisa que sale. Es idempotente en el servidor. Se usa ademas de cerrar la
  //conexion local para garantizar la desconexion aunque el cliente falle a medias
  leave: (channelId: string) =>
    apiClient.post<void>(`${channelPath(channelId)}/leave`, undefined, {
      headers: getAuthHeaders(),
    }),

  //Snapshot de quien esta conectado a un canal
  participants: (channelId: string, signal?: AbortSignal) =>
    apiClient.get<VoiceParticipantsResponse>(`${channelPath(channelId)}/participants`, {
      headers: getAuthHeaders(),
      signal,
    }),
};
