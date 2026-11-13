import { useContext } from 'react';

import type { PresenceChoice } from '../types/presence';
import { PresenceContext } from './PresenceContext';

const noop = () => undefined;

export interface UsePresenceControlsResult {
  /** Elección propia (CA3). */
  choice: PresenceChoice;
  setChoice: (choice: PresenceChoice) => void;
  /** Reportar actividad del usuario (CA2). Limitado internamente: llamarlo seguido es barato. */
  reportActivity: () => void;
  isConnected: boolean;
}

/** Controles de presencia del usuario actual. Sin `PresenceProvider` son no-ops. */
export function usePresenceControls(): UsePresenceControlsResult {
  const context = useContext(PresenceContext);
  return {
    choice: context?.choice ?? 'auto',
    setChoice: context?.setChoice ?? noop,
    reportActivity: context?.reportActivity ?? noop,
    isConnected: context?.isConnected ?? false,
  };
}
