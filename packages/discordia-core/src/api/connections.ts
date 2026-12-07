import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  ConnectionsResponse,
  SpotifyAuthorizeResponse,
  SpotifyCallbackResult,
  UserConnection,
} from '../types/connections';

/** Cuentas vinculadas del usuario (perfil > seguridad > conexiones). */
export const connectionsApi = {
  list: () =>
    apiClient.get<ConnectionsResponse>('/users/connections', { headers: getAuthHeaders() }),
  /**
   * Empieza el OAuth: devuelve la URL de Spotify a la que hay que mandar al usuario. Al
   * volver, users redirige a `/settings/security?spotify=connected|denied|error`.
   */
  startSpotify: () =>
    apiClient.post<SpotifyAuthorizeResponse>('/users/connections/spotify/start', undefined, {
      headers: getAuthHeaders(),
    }),
  /** Muestra u oculta a los demás lo que estás escuchando, sin desconectar la cuenta. */
  setSpotifyShowActivity: (showActivity: boolean) =>
    apiClient.patch<UserConnection>(
      '/users/connections/spotify',
      { show_activity: showActivity },
      { headers: getAuthHeaders() },
    ),
  disconnectSpotify: () =>
    apiClient.delete<void>('/users/connections/spotify', { headers: getAuthHeaders() }),
};

const CALLBACK_RESULTS: readonly SpotifyCallbackResult[] = ['connected', 'denied', 'error'];

/** Lee el `?spotify=` con el que users vuelve del OAuth. null si no vino o es otro valor. */
export function parseSpotifyCallbackResult(
  value: string | null | undefined,
): SpotifyCallbackResult | null {
  return CALLBACK_RESULTS.find((result) => result === value) ?? null;
}

/** Texto para el aviso que se muestra al volver de Spotify. */
export function spotifyCallbackMessage(result: SpotifyCallbackResult): string {
  switch (result) {
    case 'connected':
      return 'Conectaste tu cuenta de Spotify. Los demás van a ver lo que estás escuchando.';
    case 'denied':
      return 'Cancelaste la conexión con Spotify.';
    case 'error':
      return 'No pudimos conectar tu cuenta de Spotify. Intentá de nuevo.';
  }
}
