import { createContext } from 'react';

import type {
  MemberAddedEvent,
  MemberRemovedEvent,
  MembershipRevokedEvent,
} from '../types/membershipEvents';

export interface MembershipEventListeners {
  /** Al usuario actual se le cerró la membresía de un servidor (se fue o lo vetaron). */
  onRevoked?: (event: MembershipRevokedEvent) => void;
  /** Alguien se unió a un servidor del usuario actual. */
  onMemberAdded?: (event: MemberAddedEvent) => void;
  /** Otro miembro dejó un servidor del usuario actual. */
  onMemberRemoved?: (event: MemberRemovedEvent) => void;
}

export interface MembershipEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: MembershipEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const MembershipEventsContext = createContext<MembershipEventsContextValue>({
  subscribe: () => () => undefined,
});
