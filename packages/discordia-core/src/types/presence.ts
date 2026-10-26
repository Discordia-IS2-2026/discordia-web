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

/** Respuesta (ack) de presence:subscribe: el snapshot al que se aplican los deltas. */
export interface PresenceSubscribeAck {
  users: Record<string, UserPresenceStatus>;
}
