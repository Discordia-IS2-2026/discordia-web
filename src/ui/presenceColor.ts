export type Presence = 'online' | 'away' | 'dnd' | 'offline';

/** Color del punto de cada estado de presencia. */
export const presenceColor: Record<Presence, string> = {
  online: 'bg-status-online',
  away: 'bg-status-away',
  dnd: 'bg-status-dnd',
  offline: 'bg-status-offline',
};
