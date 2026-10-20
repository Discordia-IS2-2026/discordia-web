import { createContext } from 'react';

import type {
  MemberAddedEvent,
  MemberRemovedEvent,
  MembershipRevokedEvent,
  ServerReactivatedEvent,
  ServerSuspendedEvent,
} from '../types/membershipEvents';

export interface MembershipEventListeners {
  /** Al usuario actual se le cerró la membresía de un servidor (se fue o lo vetaron). */
  onRevoked?: (event: MembershipRevokedEvent) => void;
  /** Alguien se unió a un servidor del usuario actual. */
  onMemberAdded?: (event: MemberAddedEvent) => void;
  /** Otro miembro dejó un servidor del usuario actual. */
  onMemberRemoved?: (event: MemberRemovedEvent) => void;
  /** El staff suspendió un servidor del usuario actual (sigue siendo miembro). */
  onServerSuspended?: (event: ServerSuspendedEvent) => void;
  /** El staff levantó la suspensión de un servidor del usuario actual. */
  onServerReactivated?: (event: ServerReactivatedEvent) => void;
}

export interface MembershipEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: MembershipEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const MembershipEventsContext = createContext<MembershipEventsContextValue>({
  subscribe: () => () => undefined,
});
