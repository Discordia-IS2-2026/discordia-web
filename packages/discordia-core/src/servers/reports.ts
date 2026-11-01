import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import { useMembershipEvents } from '../realtime/useMembershipEvents';
import { REPORT_ALREADY_CLOSED, REPORT_ALREADY_PENDING } from '../types/report';
import type {
  ReportClosingStatus,
  ReportCreatedEvent,
  ReportStatus,
  ReportTargetType,
  ServerReport,
} from '../types/report';

const hasCode = (error: unknown, code: string): boolean =>
  error instanceof ApiError && error.status === 409 && error.body?.code === code;

/** CA 2: el usuario ya tiene un reporte pendiente sobre ese mensaje o usuario. */
export const isReportAlreadyPending = (error: unknown): boolean =>
  hasCode(error, REPORT_ALREADY_PENDING);

/** Mensaje para quien reporta (web y mobile), según qué reportó. */
export function getReportErrorMessage(error: unknown, targetType: ReportTargetType): string {
  const isMessage = targetType === 'MESSAGE';
  if (isReportAlreadyPending(error)) {
    return `Ya tienes un reporte pendiente sobre ${isMessage ? 'este mensaje' : 'este usuario'}. Los moderadores todavía no lo revisaron.`;
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return isMessage
          ? 'No puedes reportar tus propios mensajes.'
          : 'No puedes reportarte a ti mismo.';
      case 401:
        return 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.';
      case 403:
        return 'No puedes enviar reportes en este servidor.';
      case 404:
        return isMessage ? 'El mensaje ya no existe.' : 'El usuario ya no es miembro del servidor.';
      case 429:
        return 'Espera un momento antes de volver a intentarlo.';
      case 503:
        return 'No se pudo verificar el mensaje. Inténtalo de nuevo en unos segundos.';
    }
  }
  return 'No se pudo enviar el reporte. Inténtalo de nuevo.';
}

const reviewErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.';
    if (error.status === 403)
      return 'No tienes permiso para revisar los reportes de este servidor.';
    if (error.status === 404) return 'El servidor ya no existe.';
  }
  return fallback;
};

const mergeReports = (current: ServerReport[], incoming: ServerReport[]): ServerReport[] => {
  const ids = new Set(current.map((report) => report.id));
  return [...current, ...incoming.filter((report) => !ids.has(report.id))];
};

export interface ServerReportsState {
  reports: ServerReport[];
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
  /**
   * Cierra un reporte. 'already-closed': otro moderador lo cerró antes; en los dos
   * casos sale de la lista de pendientes. Otros errores se propagan (mensaje en
   * `getReviewErrorMessage`).
   */
  resolve: (
    reportId: string,
    status: ReportClosingStatus,
  ) => Promise<'resolved' | 'already-closed'>;
}

/**
 * Reportes de un servidor con un estado (PENDING por defecto), para moderadores.
 * Se mantiene al día con el socket de notificaciones: un report.created recarga
 * la lista de pendientes y un report.resolved saca el reporte cerrado, también
 * si lo cerró otro moderador. `enabled: false` no pide nada (no modera).
 */
export function useServerReports(
  serverId: string | undefined,
  status: ReportStatus = 'PENDING',
  enabled = true,
): ServerReportsState {
  const [reports, setReports] = useState<ServerReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(enabled && Boolean(serverId));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Cada carga invalida las anteriores: la respuesta vieja de otro servidor o
  // estado no pisa la nueva.
  const generationRef = useRef(0);
  const active = enabled && serverId ? serverId : null;

  const reload = useCallback(async () => {
    const generation = ++generationRef.current;
    if (!active) {
      setReports([]);
      setNextCursor(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const page = await serversApi.listReports(active, status);
      if (generation !== generationRef.current) return;
      setReports(page.data);
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      setError(reviewErrorMessage(loadError, 'No se pudieron cargar los reportes.'));
    } finally {
      if (generation === generationRef.current) setIsLoading(false);
    }
  }, [active, status]);

  useEffect(() => {
    setReports([]);
    setNextCursor(null);
    void reload();
  }, [reload]);

  const loadMore = useCallback(async () => {
    if (!active || !nextCursor || isLoadingMore) return;
    const generation = generationRef.current;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await serversApi.listReports(active, status, nextCursor);
      if (generation !== generationRef.current) return;
      setReports((current) => mergeReports(current, page.data));
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (generation !== generationRef.current) return;
      setError(reviewErrorMessage(loadError, 'No se pudieron cargar más reportes.'));
    } finally {
      setIsLoadingMore(false);
    }
  }, [active, status, nextCursor, isLoadingMore]);

  const removeReport = useCallback(
    (reportId: string) =>
      setReports((current) => current.filter((report) => report.id !== reportId)),
    [],
  );

  const resolve = useCallback(
    async (reportId: string, closing: ReportClosingStatus) => {
      if (!active) throw new Error('reports are not enabled');
      try {
        const closed = await serversApi.resolveReport(active, reportId, closing);
        if (status === 'PENDING') removeReport(reportId);
        else
          setReports((current) =>
            current.map((report) => (report.id === reportId ? closed : report)),
          );
        return 'resolved' as const;
      } catch (resolveError) {
        if (hasCode(resolveError, REPORT_ALREADY_CLOSED)) {
          if (status === 'PENDING') removeReport(reportId);
          return 'already-closed' as const;
        }
        throw resolveError;
      }
    },
    [active, status, removeReport],
  );

  useMembershipEvents({
    onReportCreated: (event) => {
      if (event.serverId === active && status === 'PENDING') void reload();
    },
    onReportResolved: (event) => {
      if (event.serverId !== active) return;
      if (status === 'PENDING') removeReport(event.reportId);
      else if (status === event.status) void reload();
    },
  });

  return {
    reports,
    hasMore: nextCursor !== null,
    isLoading,
    isLoadingMore,
    error,
    reload,
    loadMore,
    resolve,
  };
}

/** Mensaje para un error de `resolve` de useServerReports. */
export const getReviewErrorMessage = (error: unknown): string =>
  reviewErrorMessage(error, 'No se pudo cerrar el reporte. Inténtalo de nuevo.');

export type ReportNotification = ReportCreatedEvent;

/**
 * Avisos de reportes nuevos para el moderador conectado (solo a ellos les llega
 * report.created). Si otro moderador lo cierra antes, el aviso se va solo.
 */
export function useReportNotifications(): {
  notifications: ReportNotification[];
  dismiss: (reportId: string) => void;
} {
  const [notifications, setNotifications] = useState<ReportNotification[]>([]);
  const dismiss = useCallback(
    (reportId: string) =>
      setNotifications((current) => current.filter((item) => item.reportId !== reportId)),
    [],
  );

  useMembershipEvents({
    onReportCreated: (event) =>
      setNotifications((current) =>
        current.some((item) => item.reportId === event.reportId) ? current : [...current, event],
      ),
    onReportResolved: (event) => dismiss(event.reportId),
  });

  return { notifications, dismiss };
}
