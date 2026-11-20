import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { MusicJoinResult } from '../types/music';

// El gateway valida el JWT y reenvía a discordia-music, que canjea el código
// con la cuenta del bot. La web nunca maneja credenciales del bot.
export const musicApi = {
  /** Agrega el bot de música al servidor de la invitación. */
  join: (code: string) =>
    apiClient.post<MusicJoinResult>(
      '/music/join',
      { code },
      {
        headers: getAuthHeaders(),
      },
    ),
};
