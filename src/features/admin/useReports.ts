import { useCallback } from 'react';

import { ApiError, REPORT_ALREADY_CLOSED, useMembershipEvents } from '@discordia/core';
import type { ReportClosingStatus, ReportStatus, ServerReport } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { reportsLoadErrorMessage } from './moderationErrors';
import { usePagedList } from './usePagedList';

export type ReportOutcome = 'resolved' | 'already-closed';

const isAlreadyClosed = (error: unknown) =>
  error instanceof ApiError && error.status === 409 && error.body?.code === REPORT_ALREADY_CLOSED;

/**
 * Reportes de un servidor en un estado, a través del servicio de moderación.
 * Se mantiene al día con el socket de notificaciones: un reporte nuevo recarga
 * los pendientes y uno cerrado por otro moderador sale de la lista.
 */
export function useReports(serverId: string, status: ReportStatus) {
  const { moderation } = useServices();
  const list = usePagedList<ServerReport>(
    `${serverId}:${status}`,
    (cursor, signal) => moderation.listReports(serverId, status, cursor, signal),
    (report) => report.id,
    reportsLoadErrorMessage,
  );
  const { remove, setItems, reload } = list;

  const resolve = useCallback(
    async (reportId: string, closing: ReportClosingStatus): Promise<ReportOutcome> => {
      try {
        const closed = await moderation.resolveReport(serverId, reportId, closing);
        if (status === 'PENDING') remove(reportId);
        else setItems((current) => current.map((item) => (item.id === reportId ? closed : item)));
        return 'resolved';
      } catch (error) {
        if (!isAlreadyClosed(error)) throw error;
        if (status === 'PENDING') remove(reportId);
        return 'already-closed';
      }
    },
    [moderation, serverId, status, remove, setItems],
  );

  useMembershipEvents({
    onReportCreated: (event) => {
      if (event.serverId === serverId && status === 'PENDING') void reload();
    },
    onReportResolved: (event) => {
      if (event.serverId !== serverId) return;
      if (status === 'PENDING') remove(event.reportId);
      else if (status === event.status) void reload();
    },
  });

  return { ...list, resolve };
}
