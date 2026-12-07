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

export interface AuditLogFilters {
  action?: string;
  actorId?: string;
  userId?: string;
  order?: 'asc' | 'desc';
}

export interface AuditLogParticipants {
  actorIds: (string | null)[];
  userIds: string[];
}
