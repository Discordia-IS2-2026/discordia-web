export interface AuditLogEntry {
  id: string;
  action: string;
  actorId: string | null;
  userId: string;
  occurredAt: string;
  reason: string | null;
  until: string | null;
}

export interface AuditLogPage {
  data: AuditLogEntry[];
  nextCursor: string | null;
}
