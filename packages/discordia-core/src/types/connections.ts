// Cuentas vinculadas (discordia-users, /users/connections). Por ahora solo Spotify,
// que alimenta el estado de actividad "Escuchando en Spotify".

export type ConnectionProvider = 'spotify';

/**
 * - `active`: anda; presence lee lo que suena.
 * - `needs_reauth`: Spotify revocó el permiso; hay que volver a conectar.
 * - `error`: Spotify rechazó la cuenta (p. ej. no está en la allowlist de la app).
 */
export type ConnectionStatus = 'active' | 'needs_reauth' | 'error';

export interface UserConnection {
  provider: ConnectionProvider;
  display_name: string | null;
  show_activity: boolean;
  status: ConnectionStatus;
  connected_at: string;
}

export interface ConnectionsResponse {
  /** false: el servidor no tiene Spotify configurado y la UI oculta la conexión. */
  spotify_enabled: boolean;
  connections: UserConnection[];
}

export interface SpotifyAuthorizeResponse {
  authorize_url: string;
}

/** Resultado con el que users vuelve a la web: `/settings/security?spotify=<resultado>`. */
export type SpotifyCallbackResult = 'connected' | 'denied' | 'error';
