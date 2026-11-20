import { useContext, useEffect } from 'react';

import { PresenceContext } from './PresenceContext';
import { initialUserActivity, type UserActivityState } from './activityReducer';
import { initialUserPresence, type UserPresenceState } from './presenceReducer';

const NO_PRESENCE: UserPresenceState = initialUserPresence;
const NO_ACTIVITY: UserActivityState = initialUserActivity;

export interface UseUserPresenceResult {
  /** userId -> estado conocido. Ausente = todavía no se sabe (tratar como offline). */
  presence: UserPresenceState;
  /** userId -> actividad ("Escuchando en Spotify"). Ausente = sin actividad. */
  activities: UserActivityState;
  isConnected: boolean;
}

/**
 * Estado de actividad de los usuarios indicados. Requiere `PresenceProvider` arriba; sin
 * provider no suscribe nada y devuelve un mapa vacío (la UI muestra "desconectado").
 */
export function useUserPresence(userIds: readonly string[]): UseUserPresenceResult {
  const context = useContext(PresenceContext);
  const watch = context?.watch;
  // Clave estable: el efecto se re-ejecuta solo si cambia el CONJUNTO de ids.
  const key = [...new Set(userIds)].sort().join(',');

  useEffect(() => {
    if (!watch || key === '') return;
    return watch(key.split(','));
  }, [watch, key]);

  return {
    presence: context?.presence ?? NO_PRESENCE,
    activities: context?.activities ?? NO_ACTIVITY,
    isConnected: context?.isConnected ?? false,
  };
}
