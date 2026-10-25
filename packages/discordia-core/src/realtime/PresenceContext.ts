import { createContext } from 'react';

import type { PresenceChoice } from '../types/presence';
import type { UserPresenceState } from './presenceReducer';

export interface PresenceContextValue {
  presence: UserPresenceState;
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
