import { createContext } from 'react';

import type { PresenceChoice } from '../types/presence';
import type { UserActivityState } from './activityReducer';
import type { UserPresenceState } from './presenceReducer';

export interface PresenceContextValue {
  presence: UserPresenceState;
  /**
   * userId -> lo que está escuchando. Solo usuarios mirados y con estado visible.
   * Opcional para que los providers de prueba que no la usan no tengan que armarla.
   */
  activities?: UserActivityState;
  isConnected: boolean;
  /** Empieza a mirar a estos usuarios. Devuelve la función que deja de mirarlos. */
  watch: (userIds: readonly string[]) => () => void;
  /** Elección propia (CA3). Vuelve a `auto` al cerrar la sesión de presencia. */
  choice: PresenceChoice;
  setChoice: (choice: PresenceChoice) => void;
  /** Reporta actividad del usuario (CA2). Se limita internamente: no manda más de una por intervalo. */
  reportActivity: () => void;
}

export const PresenceContext = createContext<PresenceContextValue | null>(null);
