import { createContext } from 'react';

import type { MentionReceivedEvent } from '../types/readState';

export type MentionListener = (event: MentionReceivedEvent) => void;

export interface MentionEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listener: MentionListener) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ninguna mención. */
export const MentionEventsContext = createContext<MentionEventsContextValue>({
  subscribe: () => () => undefined,
});
