import { useEffect, useRef, useState } from 'react';

import {
  getReviewErrorMessage,
  serversApi,
  useServerReports,
  useUserProfiles,
} from '@discordia/core';
import type {
  ReportClosingStatus,
  ReportStatus,
  ServerReport,
  ServerSummary,
} from '@discordia/core';

import { BanMemberModal } from './BanMemberModal';

interface ReportsModalProps {
  server: ServerSummary;
  /** Nombre de cada canal del servidor por id, para los reportes de mensajes. */
  channelNames?: Record<string, string>;
  onClose: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const STATUS_TABS: { status: ReportStatus; label: string }[] = [
  { status: 'PENDING', label: 'Pendientes' },
  { status: 'RESOLVED', label: 'Resueltos' },
  { status: 'DISMISSED', label: 'Descartados' },
];

/** Moderadores (owner o ADMINISTRATOR): revisar, resolver y descartar reportes. */
export function ReportsModal({ server, channelNames = {}, onClose }: ReportsModalProps) {
  const [status, setStatus] = useState<ReportStatus>('PENDING');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  // Reporte cuyo usuario se está vetando: al confirmar el veto se resuelve.
  const [banningReport, setBanningReport] = useState<ServerReport | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { reports, hasMore, isLoading, isLoadingMore, error, reload, loadMore, resolve } =
    useServerReports(server.id, status);
  const profiles = useUserProfiles(
    reports.flatMap((report) => [
      report.reporterId,
      report.targetUserId,
      ...(report.resolvedBy ? [report.resolvedBy] : []),
    ]),
  );
  const displayName = (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const close = async (report: ServerReport, closing: ReportClosingStatus, bannedName?: string) => {
    if (closingId) return;
    setClosingId(report.id);
    setActionError(null);
    setNotice(null);
    try {
      const outcome = await resolve(report.id, closing);
      const banned = bannedName ? `Vetaste a ${bannedName}. ` : '';
      setNotice(
        outcome === 'already-closed'
          ? `${banned}Otro moderador ya había cerrado ese reporte.`
          : bannedName
            ? `${banned}El reporte quedó resuelto.`
            : closing === 'RESOLVED'
              ? 'Reporte marcado como resuelto.'
              : 'Reporte descartado.',
      );
    } catch (caughtError) {
      setActionError(getReviewErrorMessage(caughtError));
    } finally {
      setClosingId(null);
    }
  };

  const targetLabel = (report: ServerReport) =>
    report.targetType === 'MESSAGE'
      ? `Mensaje de ${displayName(report.targetUserId)}${
          report.channelId && channelNames[report.channelId]
            ? ` en #${channelNames[report.channelId]}`
            : ''
        }`
      : `Usuario ${displayName(report.targetUserId)}`;

  return (
    <dialog
      aria-busy={isLoading || closingId !== null}
      aria-labelledby="server-reports-title"
      className="modal ownership-transfers-modal server-reports-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!closingId) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="server-reports-title">Reportes de {server.name}</h2>
      <p>Lo que los miembros reportaron para que lo revises.</p>

      <div aria-label="Estado de los reportes" className="report-tabs" role="tablist">
        {STATUS_TABS.map((tab) => (
          <button
            aria-selected={status === tab.status}
            className={status === tab.status ? 'active' : undefined}
            key={tab.status}
            onClick={() => {
              setStatus(tab.status);
              setNotice(null);
              setActionError(null);
            }}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="server-bans-notice" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}

      {isLoading && reports.length === 0 && (
        <div className="transfer-list-state" role="status">
          <span aria-hidden="true" className="spinner" />
          Cargando reportes...
        </div>
      )}

      {!isLoading && error && reports.length === 0 && (
        <div className="transfer-list-error" role="alert">
          <span>{error}</span>
          <button onClick={() => void reload()} type="button">
            Reintentar
          </button>
        </div>
      )}

      {!isLoading && !error && reports.length === 0 && (
        <p className="transfer-list-empty">
          {status === 'PENDING' ? 'No hay reportes pendientes.' : 'No hay reportes.'}
        </p>
      )}

      {reports.length > 0 && (
        <ul className="ownership-transfer-list">
          {reports.map((report) => (
            <li key={report.id}>
              <div className="ownership-transfer-heading">
                <strong>{targetLabel(report)}</strong>
                <span>{dateFormatter.format(new Date(report.createdAt))}</span>
              </div>
              {report.messageContent !== null && (
                <blockquote className="report-target">{report.messageContent}</blockquote>
              )}
              <dl>
                <div>
                  <dt>Reportado por</dt>
                  <dd title={report.reporterId}>{displayName(report.reporterId)}</dd>
                </div>
                <div>
                  <dt>Motivo</dt>
                  <dd>{report.reason}</dd>
                </div>
                {report.resolvedBy && report.resolvedAt && (
                  <div>
                    <dt>{report.status === 'RESOLVED' ? 'Resuelto por' : 'Descartado por'}</dt>
                    <dd title={report.resolvedBy}>
                      {displayName(report.resolvedBy)} ·{' '}
                      {dateFormatter.format(new Date(report.resolvedAt))}
                    </dd>
                  </div>
                )}
              </dl>
              {report.status === 'PENDING' && (
                <div className="ownership-transfer-actions">
                  <button
                    aria-label={`Descartar reporte: ${targetLabel(report)}`}
                    className="secondary-button"
                    disabled={closingId !== null}
                    onClick={() => void close(report, 'DISMISSED')}
                    type="button"
                  >
                    Descartar
                  </button>
                  <button
                    aria-label={`Marcar como resuelto: ${targetLabel(report)}`}
                    className="primary-button"
                    disabled={closingId !== null}
                    onClick={() => void close(report, 'RESOLVED')}
                    type="button"
                  >
                    {closingId === report.id ? 'Guardando...' : 'Resuelto'}
                  </button>
                  {/* Al owner no lo veta nadie; la jerarquía de roles la valida servers. */}
                  {report.targetUserId !== server.ownerId && (
                    <button
                      aria-label={`Vetar y resolver: ${targetLabel(report)}`}
                      className="danger-button"
                      disabled={closingId !== null}
                      onClick={() => {
                        setNotice(null);
                        setActionError(null);
                        setBanningReport(report);
                      }}
                      type="button"
                    >
                      Vetar y resolver
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && reports.length > 0 && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {hasMore && !isLoading && (
        <button
          className="members-load-more"
          disabled={isLoadingMore}
          onClick={() => void loadMore()}
          type="button"
        >
          {isLoadingMore ? 'Cargando...' : 'Cargar más'}
        </button>
      )}

      <div className="modal-actions">
        <button
          className="secondary-button"
          disabled={closingId !== null}
          onClick={onClose}
          type="button"
        >
          Cerrar
        </button>
      </div>

      {banningReport && (
        <BanMemberModal
          initialReason={banningReport.reason}
          member={{ userId: banningReport.targetUserId }}
          onBan={(reason) => serversApi.banMember(server.id, banningReport.targetUserId, reason)}
          onBanned={() => {
            const report = banningReport;
            setBanningReport(null);
            void close(report, 'RESOLVED', displayName(report.targetUserId));
          }}
          onClose={() => setBanningReport(null)}
          server={server}
        />
      )}
    </dialog>
  );
}
