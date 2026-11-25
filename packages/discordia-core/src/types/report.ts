import type { MessageAttachment } from './message';

export type ReportTargetType = 'MESSAGE' | 'USER';
export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';
/** Cómo cierra un moderador un reporte: RESOLVED (se tomó una medida) o DISMISSED. */
export type ReportClosingStatus = Exclude<ReportStatus, 'PENDING'>;

/** `code` del 409 cuando el usuario ya tiene un reporte pendiente sobre ese contenido. */
export const REPORT_ALREADY_PENDING = 'REPORT_ALREADY_PENDING';
/** `code` del 409 cuando otro moderador ya cerró el reporte. */
export const REPORT_ALREADY_CLOSED = 'REPORT_ALREADY_CLOSED';
export const REPORT_REASON_MAX_LENGTH = 512;

export type CreateReportInput =
  | { targetType: 'MESSAGE'; messageId: string; reason: string }
  | { targetType: 'USER'; userId: string; reason: string };

export interface ServerReport {
  id: string;
  serverId: string;
  reporterId: string;
  targetType: ReportTargetType;
  /** Usuario reportado, o autor del mensaje reportado. */
  targetUserId: string;
  messageId: string | null;
  channelId: string | null;
  /** Copia del texto al momento de reportar; null en reportes de usuario. */
  messageContent: string | null;
  /**
   * Copia de los adjuntos (imágenes, videos, archivos y GIFs) al reportar; null
   * en reportes de usuario. Puede faltar si servers todavía no lo manda.
   */
  messageAttachments?: MessageAttachment[] | null;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
}

export interface ServerReportsPage {
  data: ServerReport[];
  nextCursor: string | null;
}

/** Socket de notificaciones (room user:{id}, solo moderadores): llegó un reporte nuevo. */
export interface ReportCreatedEvent {
  serverId: string;
  reportId: string;
  targetType: ReportTargetType;
  createdAt: string;
}

/** Socket de notificaciones (room user:{id}, solo moderadores): un moderador cerró un reporte. */
export interface ReportResolvedEvent {
  serverId: string;
  reportId: string;
  status: ReportClosingStatus;
  resolvedBy: string;
  resolvedAt: string;
}
