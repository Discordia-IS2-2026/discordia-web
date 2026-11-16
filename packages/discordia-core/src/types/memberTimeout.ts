/** Duraciones que acepta discordia-servers para aislar a un miembro (segundos). */
export type MemberTimeoutDurationSeconds = 60 | 300 | 600 | 3600 | 86400 | 604800;

/** PUT /servers/{serverId}/members/{membershipId}/timeout. */
export interface SetMemberTimeoutInput {
  durationSeconds: MemberTimeoutDurationSeconds;
  /** Opcional; servers lo recorta y lo guarda (hasta 512 caracteres). */
  reason?: string | null;
}

/** Respuesta del PUT: el miembro queda aislado hasta `until` (ISO 8601, UTC). */
export interface MemberTimeout {
  userId: string;
  until: string;
}

/** GET /servers/{serverId}/members/me/timeout. */
export interface MyMemberTimeout {
  /** Fin del aislamiento vigente, o null si no está aislado o ya venció. */
  timedOutUntil: string | null;
}

/**
 * Socket de notificaciones (rooms server:{id} y user:{id}): cambió el aislamiento de
 * userId (lo aislaron, se reemplazó, lo levantaron o venció). Es solo un aviso: el
 * cliente vuelve a pedir el estado, nunca interpreta el evento.
 */
export interface MemberTimeoutChangedEvent {
  serverId: string;
  userId: string;
}
