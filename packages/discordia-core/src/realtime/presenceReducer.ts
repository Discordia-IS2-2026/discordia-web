import type { PresenceChangedEvent, PresenceSubscribeAck, UserPresenceStatus } from '../types/presence';

// Estado de presencia: estado conocido por usuario.
// Snapshot + deltas, como voz: el snapshot ACTUALIZA los usuarios pedidos y los deltas
// ajustan uno a uno. Todas las acciones son idempotentes: un delta duplicado o fuera de
// orden no cambia nada (y devuelve el mismo objeto, para no re-renderizar).
export type UserPresenceState = Record<string, UserPresenceStatus>;

export type UserPresenceAction =
  | { type: 'snapshot'; ack: PresenceSubscribeAck }
  | { type: 'changed'; event: PresenceChangedEvent }
  | { type: 'forget'; userIds: string[] }
  | { type: 'reset' };

export const initialUserPresence: UserPresenceState = {};

export function userPresenceReducer(state: UserPresenceState, action: UserPresenceAction): UserPresenceState {
  switch (action.type) {
    case 'snapshot': {
      const next: UserPresenceState = { ...state, ...action.ack.users };
      return sameStatuses(state, next) ? state : next;
    }
    case 'changed': {
      const { userId, status } = action.event;
      if (state[userId] === status) return state;
      return { ...state, [userId]: status };
    }
    case 'forget': {
      if (!action.userIds.some((id) => id in state)) return state;
      const next = { ...state };
      for (const id of action.userIds) delete next[id];
      return next;
    }
    case 'reset':
      return initialUserPresence;
  }
}

function sameStatuses(a: UserPresenceState, b: UserPresenceState): boolean {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((id) => a[id] === b[id]);
}
