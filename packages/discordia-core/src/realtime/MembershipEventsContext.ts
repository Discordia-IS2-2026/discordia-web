import { createContext } from 'react';

import type {
  MemberAddedEvent,
  MemberRemovedEvent,
  MembershipRevokedEvent,
  ServerDeletedEvent,
  ServerReactivatedEvent,
  ServerSuspendedEvent,
  ServerUpdatedEvent,
} from '../types/membershipEvents';
import type { MemberTimeoutChangedEvent } from '../types/memberTimeout';
import type { ReportCreatedEvent, ReportResolvedEvent } from '../types/report';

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
  /** Se borró para siempre un servidor del usuario actual (lo borró el owner o el staff). */
  onServerDeleted?: (event: ServerDeletedEvent) => void;
  /** Se editó el nombre, el ícono o el banner de un servidor del usuario actual. */
  onServerUpdated?: (event: ServerUpdatedEvent) => void;
  /** Llegó un reporte nuevo a un servidor que el usuario actual modera. */
  onReportCreated?: (event: ReportCreatedEvent) => void;
  /** Un moderador (puede ser el mismo usuario en otra pestaña) cerró un reporte. */
  onReportResolved?: (event: ReportResolvedEvent) => void;
  /**
   * Cambió el aislamiento temporal de un miembro (puede ser el usuario actual). Solo
   * un aviso: hay que volver a pedir el estado (lista de miembros). El propio estado
   * del usuario actual (useMyMemberTimeout) y sus permisos de canales ya se recargan
   * solos en UnreadProvider.
   */
  onMemberTimeoutChanged?: (event: MemberTimeoutChangedEvent) => void;
}

export interface MembershipEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: MembershipEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const MembershipEventsContext = createContext<MembershipEventsContextValue>({
  subscribe: () => () => undefined,
});
