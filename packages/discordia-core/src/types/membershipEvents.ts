/** Motivo con el que se cerró una membresía. Puede llegar uno nuevo: no asumir que son solo estos. */
export type MembershipRevokedReason = 'LEFT' | 'BANNED' | (string & {});

/** Socket de notificaciones (room user:{id}): se cerró una membresía del usuario actual. */
export interface MembershipRevokedEvent {
  serverId: string;
  reason: MembershipRevokedReason;
  revokedAt: string;
}

/** Socket de notificaciones (room server:{id}): alguien se unió al servidor. */
export interface MemberAddedEvent {
  serverId: string;
  userId: string;
}

/** Socket de notificaciones (room server:{id}): alguien dejó de ser miembro del servidor. */
export interface MemberRemovedEvent {
  serverId: string;
  userId: string;
  reason: MembershipRevokedReason;
}

/** Socket de notificaciones (room server:{id}): el staff suspendió el servidor. */
export interface ServerSuspendedEvent {
  serverId: string;
}

/** Socket de notificaciones (room server:{id}): el staff levantó la suspensión. */
export interface ServerReactivatedEvent {
  serverId: string;
}

/** Socket de notificaciones (room server:{id}): el servidor se borró para siempre (owner o staff). */
export interface ServerDeletedEvent {
  serverId: string;
}
