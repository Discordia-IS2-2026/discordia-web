import type {
  PresenceActivityChangedEvent,
  PresenceSubscribeAck,
  UserActivity,
} from '../types/presence';

// Actividad enriquecida por usuario ("Escuchando en Spotify"). Va aparte del estado de
// presencia para no cambiar la forma de `presence` (userId -> estado) que ya usa la UI.
// Mismo protocolo: el snapshot es la verdad para los usuarios pedidos y los deltas
// ajustan uno a uno. Si nada cambia se devuelve el mismo objeto (sin re-render).
export type UserActivityState = Record<string, UserActivity>;

export type UserActivityAction =
  | { type: 'snapshot'; ack: PresenceSubscribeAck }
  | { type: 'changed'; event: PresenceActivityChangedEvent }
  | { type: 'forget'; userIds: string[] }
  | { type: 'reset' };

export const initialUserActivity: UserActivityState = {};

export function userActivityReducer(
  state: UserActivityState,
  action: UserActivityAction,
): UserActivityState {
  switch (action.type) {
    case 'snapshot': {
      // Un usuario pedido que no viene en `activities` no tiene actividad: se borra la vieja.
      const activities = action.ack.activities ?? {};
      let next = state;
      for (const userId of Object.keys(action.ack.users)) {
        next = setActivity(next, userId, activities[userId] ?? null);
      }
      return next;
    }
    case 'changed':
      return setActivity(state, action.event.userId, action.event.activity);
    case 'forget': {
      if (!action.userIds.some((id) => id in state)) return state;
      const next = { ...state };
      for (const id of action.userIds) delete next[id];
      return next;
    }
    case 'reset':
      return initialUserActivity;
  }
}

function setActivity(
  state: UserActivityState,
  userId: string,
  activity: UserActivity | null,
): UserActivityState {
  const current = state[userId];
  if (!activity) {
    if (!current) return state;
    const next = { ...state };
    delete next[userId];
    return next;
  }
  if (current && sameActivity(current, activity)) return state;
  return state === initialUserActivity ? { [userId]: activity } : { ...state, [userId]: activity };
}

// `updatedAt` cambia en cada sondeo aunque la canción sea la misma: no cuenta.
function sameActivity(a: UserActivity, b: UserActivity): boolean {
  return (
    a.kind === b.kind &&
    a.title === b.title &&
    a.artist === b.artist &&
    a.album === b.album &&
    a.albumArtUrl === b.albumArtUrl &&
    a.trackUrl === b.trackUrl &&
    a.isPlaying === b.isPlaying
  );
}

/** "Artista — Tema" o solo el tema si Spotify no trajo artista. */
export function formatActivityTrack(activity: UserActivity): string {
  return activity.artist ? `${activity.title} — ${activity.artist}` : activity.title;
}

/** Etiqueta corta para listas: "Escuchando Spotify" / "Spotify en pausa". */
export function activityLabel(activity: UserActivity): string {
  return activity.isPlaying ? 'Escuchando Spotify' : 'Spotify en pausa';
}
