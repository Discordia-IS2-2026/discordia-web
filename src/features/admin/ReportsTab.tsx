import { useMemo, useState } from 'react';

import { useUserProfiles } from '@discordia/core';
import type {
  ReportClosingStatus,
  ReportStatus,
  ServerReport,
  ServerSummary,
} from '@discordia/core';

import { MessageAttachments } from '../chat/MessageAttachments';
import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { cx } from '../../ui/cx';
import { EmptyState } from '../../ui/EmptyState';
import { TextField } from '../../ui/TextField';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';
import { banErrorMessage, reportReviewErrorMessage } from './moderationErrors';
import { useModerationAction } from './useModerationAction';
import { useReports } from './useReports';

const dateFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });

const STATUS_TABS: { status: ReportStatus; label: string }[] = [
  { status: 'PENDING', label: 'Pendientes' },
  { status: 'RESOLVED', label: 'Resueltos' },
  { status: 'DISMISSED', label: 'Descartados' },
];

type Review = { report: ServerReport; closing: ReportClosingStatus };

interface ReportsTabProps {
  server: ServerSummary;
  /** Nombre de cada canal por id, para ubicar los mensajes reportados. */
  channelNames: Record<string, string>;
  onMembersChanged: () => void;
}

/** Moderadores: revisar, resolver, descartar y banear desde un reporte. */
export function ReportsTab({ server, channelNames, onMembersChanged }: ReportsTabProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const [status, setStatus] = useState<ReportStatus>('PENDING');
  const [reason, setReason] = useState('');
  const reports = useReports(server.id, status);
  const ids = useMemo(
    () =>
      reports.items.flatMap((report) => [
        report.reporterId,
        report.targetUserId,
        ...(report.resolvedBy ? [report.resolvedBy] : []),
      ]),
    [reports.items],
  );
  const profiles = useUserProfiles(ids);
  const nameOf = (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8);
  const targetLabel = (report: ServerReport) =>
    report.targetType === 'MESSAGE'
      ? `Mensaje de ${nameOf(report.targetUserId)}${
          report.channelId && channelNames[report.channelId]
            ? ` en #${channelNames[report.channelId]}`
            : ''
        }`
      : `Usuario ${nameOf(report.targetUserId)}`;

  const notifyOutcome = (outcome: string, done: string) =>
    toast.show(
      outcome === 'already-closed' ? 'Otro moderador ya había cerrado ese reporte.' : done,
      {
        tone: 'success',
      },
    );

  const review = useModerationAction({
    run: ({ report, closing }: Review) => reports.resolve(report.id, closing),
    errorMessage: reportReviewErrorMessage,
    onSuccess: ({ closing }, outcome) =>
      notifyOutcome(
        outcome,
        closing === 'RESOLVED' ? 'Reporte marcado como resuelto.' : 'Reporte descartado.',
      ),
  });

  const banAndResolve = useModerationAction({
    run: async (report: ServerReport) => {
      await moderation.ban(server.id, report.targetUserId, reason.trim() || undefined);
      return reports.resolve(report.id, 'RESOLVED');
    },
    errorMessage: banErrorMessage,
    onSuccess: (report, outcome) => {
      onMembersChanged();
      notifyOutcome(
        outcome,
        `Baneaste a ${nameOf(report.targetUserId)} y el reporte quedó resuelto.`,
      );
    },
  });

  return (
    <>
      <AdminSectionHeader
        description="Lo que los miembros reportaron para que lo revises."
        title="Reportes"
      />
      <div
        aria-label="Estado de los reportes"
        className="mb-5 inline-flex gap-1 rounded-xl bg-white/5 p-1"
        role="tablist"
      >
        {STATUS_TABS.map((tab) => (
          <button
            aria-selected={status === tab.status}
            className={cx(
              'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
              status === tab.status ? 'bg-primary-500 text-fg' : 'text-fg-subtle hover:text-fg',
            )}
            key={tab.status}
            onClick={() => setStatus(tab.status)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      <ListStatus
        error={reports.error}
        isLoading={reports.isLoading}
        loadingLabel="Cargando reportes..."
        onRetry={() => void reports.reload()}
      />
      {!reports.isLoading && !reports.error && reports.items.length === 0 && (
        <EmptyState
          icon="flag"
          title={status === 'PENDING' ? 'No hay reportes pendientes' : 'No hay reportes'}
        />
      )}
      {!reports.isLoading && (
        <ul aria-label="Reportes" className="space-y-2">
          {reports.items.map((report) => (
            <li className="animate-enter rounded-2xl border border-white/5 p-4" key={report.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <strong className="text-sm">{targetLabel(report)}</strong>
                <span className="text-[10px] text-fg-faint">
                  {dateFormatter.format(new Date(report.createdAt))}
                </span>
              </div>
              {report.targetType === 'MESSAGE' && (
                <ReportedMessage
                  attachments={report.messageAttachments ?? []}
                  content={report.messageContent ?? ''}
                />
              )}
              <dl className="mt-3 grid gap-1 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-3">
                <dt className="text-fg-faint">Reportado por</dt>
                <dd>{nameOf(report.reporterId)}</dd>
                <dt className="text-fg-faint">Motivo</dt>
                <dd className="text-fg-secondary">{report.reason}</dd>
                {report.resolvedBy && report.resolvedAt && (
                  <>
                    <dt className="text-fg-faint">
                      {report.status === 'RESOLVED' ? 'Resuelto por' : 'Descartado por'}
                    </dt>
                    <dd>
                      {nameOf(report.resolvedBy)} ·{' '}
                      {dateFormatter.format(new Date(report.resolvedAt))}
                    </dd>
                  </>
                )}
              </dl>
              {report.status === 'PENDING' && (
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button
                    aria-label={`Descartar reporte: ${targetLabel(report)}`}
                    onClick={() => review.request({ report, closing: 'DISMISSED' })}
                    size="sm"
                    variant="secondary"
                  >
                    Descartar
                  </Button>
                  <Button
                    aria-label={`Marcar como resuelto: ${targetLabel(report)}`}
                    onClick={() => review.request({ report, closing: 'RESOLVED' })}
                    size="sm"
                  >
                    Resuelto
                  </Button>
                  {/* Al owner no lo banea nadie; la jerarquía de roles la valida servers. */}
                  {report.targetUserId !== server.ownerId && (
                    <Button
                      aria-label={`Banear y resolver: ${targetLabel(report)}`}
                      onClick={() => {
                        setReason(report.reason);
                        banAndResolve.request(report);
                      }}
                      size="sm"
                      variant="danger-soft"
                    >
                      Banear y resolver
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <LoadMore
        hasMore={reports.hasMore}
        isLoading={reports.isLoadingMore}
        onLoadMore={() => void reports.loadMore()}
      />

      {review.target && (
        <ConfirmDialog
          confirmLabel={review.target.closing === 'RESOLVED' ? 'Marcar resuelto' : 'Descartar'}
          description={
            review.target.closing === 'RESOLVED'
              ? 'El reporte se cierra indicando que se tomó una medida.'
              : 'El reporte se cierra sin tomar medidas. Quien reportó podrá volver a reportarlo.'
          }
          error={review.error}
          icon="flag"
          onClose={review.cancel}
          onConfirm={() => void review.confirm()}
          pending={review.isPending}
          pendingLabel="Guardando..."
          title={targetLabel(review.target.report)}
          tone="primary"
        />
      )}

      {banAndResolve.target && (
        <ConfirmDialog
          confirmLabel="Banear y resolver"
          description={`${nameOf(banAndResolve.target.targetUserId)} no va a poder volver a unirse y el reporte queda resuelto.`}
          error={banAndResolve.error}
          icon="ban"
          onClose={banAndResolve.cancel}
          onConfirm={() => void banAndResolve.confirm()}
          pending={banAndResolve.isPending}
          pendingLabel="Baneando..."
          title={`Banear a ${nameOf(banAndResolve.target.targetUserId)}`}
        >
          <TextField
            disabled={banAndResolve.isPending}
            label="Motivo (opcional)"
            maxLength={512}
            onChange={(event) => setReason(event.target.value)}
            value={reason}
          />
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * Copia de lo reportado: texto y adjuntos (imágenes, videos, archivos y GIFs). Un
 * mensaje sin texto ni adjuntos guardados (reportes previos a guardar adjuntos)
 * lo dice, en vez de dejar la cita vacía.
 */
function ReportedMessage({
  content,
  attachments,
}: {
  content: string;
  attachments: NonNullable<ServerReport['messageAttachments']>;
}) {
  const hasText = content.trim().length > 0;
  return (
    <blockquote className="mt-3 rounded-xl border-l-2 border-primary-400/40 bg-white/[0.03] px-3 py-2 text-sm text-fg-secondary">
      {hasText && <p className="whitespace-pre-wrap break-words">{content}</p>}
      {attachments.length > 0 ? (
        <MessageAttachments
          attachments={attachments.map((item) => ({ ...item, key: item.url }))}
          className={hasText ? undefined : 'mt-0'}
        />
      ) : (
        !hasText && (
          <p className="italic text-fg-faint">Mensaje sin texto (adjunto no disponible).</p>
        )
      )}
    </blockquote>
  );
}
