import { useMemo } from 'react';

import { useAuth, usePresenceControls, useUserPresence } from '@discordia/core';

import type { Presence } from '../ui/Avatar';
import { PRESENCE_DISPLAY } from './presenceDisplay';

const NO_IDS: string[] = [];

/**
 * Estado propio tal como lo ven los demás: la elección manual (No molestar,
 * Invisible) manda; en automático, lo que informa presence (En línea o Ausente
 * por inactividad).
 */
export function useOwnPresence(): { dot: Presence; label: string } {
  const { user } = useAuth();
  const { choice } = usePresenceControls();
  const userId = user?.id;
  const ids = useMemo(() => (userId ? [userId] : NO_IDS), [userId]);
  const { presence } = useUserPresence(ids);
  if (choice === 'dnd') return PRESENCE_DISPLAY.dnd;
  if (choice === 'invisible') return { dot: 'offline', label: 'Invisible' };
  // Mientras no llega el estado propio (o si figura offline por una reconexión), en línea.
  return userId && presence[userId] === 'idle' ? PRESENCE_DISPLAY.idle : PRESENCE_DISPLAY.online;
}
