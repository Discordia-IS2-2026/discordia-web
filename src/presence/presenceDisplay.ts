import type { UserPresenceStatus } from '@discordia/core';

import type { Presence } from '../ui/Avatar';

/** Punto del avatar y texto para cada estado de presencia. */
export const PRESENCE_DISPLAY: Record<UserPresenceStatus, { dot: Presence; label: string }> = {
  online: { dot: 'online', label: 'En línea' },
  idle: { dot: 'away', label: 'Ausente' },
  dnd: { dot: 'dnd', label: 'No molestar' },
  offline: { dot: 'offline', label: 'Desconectado' },
};
