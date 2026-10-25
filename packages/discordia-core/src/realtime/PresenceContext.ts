import { createContext } from 'react';

import type { UserPresenceState } from './presenceReducer';

export interface PresenceContextValue {
  presence: UserPresenceState;
  isConnected: boolean;
  /** Empieza a mirar a estos usuarios. Devuelve la función que deja de mirarlos. */
  watch: (userIds: readonly string[]) => () => void;
}

export const PresenceContext = createContext<PresenceContextValue | null>(null);
