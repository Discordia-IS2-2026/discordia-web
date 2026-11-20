// Presencia de usuario (discordia-presence, socket /presence-socket). Refleja el contrato
// de discordia-presence/README.md: si cambia alla, cambia aca.

/** Estado de actividad visible para otros usuarios. */
export type UserPresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';

/** Elección del propio usuario (CA3). `auto` = en línea / ausente según la actividad. */
export type PresenceChoice = 'auto' | 'dnd' | 'invisible';

/** Delta que llega por el socket (presence:changed). */
export interface PresenceChangedEvent {
  userId: string;
  status: UserPresenceStatus;
  occurredAt: string;
}

/** Lo que el usuario está escuchando en Spotify (lo sondea discordia-presence). */
export interface SpotifyActivity {
  kind: 'spotify';
  title: string;
  artist: string | null;
  album: string | null;
  albumArtUrl: string | null;
  trackUrl: string | null;
  /** false = pausado (sigue siendo la última canción). */
  isPlaying: boolean;
  updatedAt: string;
}

/** Estado de actividad enriquecido. Solo llega con estado visible (nunca invisible/offline). */
export type UserActivity = SpotifyActivity;

/** Delta de actividad (presence:activity-changed). `null` = dejó de escuchar o la ocultó. */
export interface PresenceActivityChangedEvent {
  userId: string;
  activity: UserActivity | null;
  occurredAt: string;
}

/** Respuesta (ack) de presence:subscribe: el snapshot al que se aplican los deltas. */
export interface PresenceSubscribeAck {
  users: Record<string, UserPresenceStatus>;
  /** Solo los usuarios pedidos que tienen actividad; el resto no la tiene. */
  activities?: Record<string, UserActivity>;
}
