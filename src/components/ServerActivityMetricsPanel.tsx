import { useEffect, useState } from 'react';
import {
  getUserErrorMessage,
  serverActivityCsv,
  serverActivityCsvFilename,
  serversApi,
} from '@discordia/core';
import type { ServerActivityMetrics, ServerActivityPeriod } from '@discordia/core';
import { ServerMemberGrowthChart } from './ServerMemberGrowthChart';
import { DailyMetricsChart } from './DailyMetricsChart';
import { AdminSectionHeader, ListStatus } from '../features/admin/AdminSection';
import { Button } from '../ui/Button';

const PERIODS: { value: ServerActivityPeriod; label: string }[] = [
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: '90d', label: '90 días' },
];

export function ServerActivityMetricsPanel({
  serverId,
  serverName,
}: {
  serverId: string;
  serverName: string;
}) {
  const [period, setPeriod] = useState<ServerActivityPeriod>('7d');
  const [metrics, setMetrics] = useState<ServerActivityMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmExport, setConfirmExport] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setMetrics(null);
    setError(null);
    setConfirmExport(false);
    setExportError(null);
    serversApi
      .getActivityMetrics(serverId, period, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setMetrics(result);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setError(getUserErrorMessage(caught, 'No pudimos cargar las métricas.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [serverId, period, attempt]);

  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    try {
      // Recheck permissions and fetch the full export window on confirmation.
      const result = await serversApi.getActivityMetrics(serverId, period);
      if (result.serverId !== serverId || result.period !== period)
        throw new Error(
          'Las métricas recibidas no coinciden con el servidor y el período seleccionado.',
        );
      const blob = new Blob(['\uFEFF', serverActivityCsv(result, serverName)], {
        type: 'text/csv;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = serverActivityCsvFilename(result, serverName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setConfirmExport(false);
    } catch (caught: unknown) {
      setExportError(getUserErrorMessage(caught, 'No pudimos exportar las métricas.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-labelledby="server-activity-title" className="space-y-6">
      <AdminSectionHeader
        id="server-activity-title"
        title="Actividad del servidor"
        description="Consultá la actividad y la evolución de miembros del servidor."
        action={
          <Button
            disabled={loading || !metrics || exporting}
            loading={exporting}
            onClick={() => setConfirmExport(true)}
            variant="secondary"
          >
            Exportar CSV
          </Button>
        }
      />
      <div aria-label="Período de actividad" className="flex flex-wrap gap-2" role="group">
        {PERIODS.map(({ value, label }) => (
          <Button
            aria-pressed={period === value}
            variant={period === value ? 'primary' : 'secondary'}
            key={value}
            onClick={() => setPeriod(value)}
            type="button"
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="space-y-2">
        {confirmExport && (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Confirmar exportación CSV"
          >
            <span className="text-sm text-fg-subtle">
              ¿Exportar el detalle diario de {PERIODS.find((item) => item.value === period)?.label}?
            </span>
            <Button
              loading={exporting}
              size="sm"
              disabled={exporting}
              onClick={() => void exportCsv()}
              type="button"
            >
              {exporting ? 'Generando…' : 'Confirmar exportación'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={exporting}
              onClick={() => setConfirmExport(false)}
              type="button"
            >
              Cancelar
            </Button>
          </div>
        )}
        {exportError && (
          <p className="text-danger-300" role="alert">
            {exportError}
          </p>
        )}
      </div>
      <ListStatus
        isLoading={loading}
        error={error}
        loadingLabel="Cargando métricas…"
        onRetry={() => setAttempt((value) => value + 1)}
      />
      {metrics && !loading && !metrics.hasActivity && (
        <p className="text-fg-subtle" role="status">
          No hubo actividad en este período.
        </p>
      )}
      {metrics && !loading && metrics.hasActivity && (
        <dl className="grid animate-enter gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <dt className="text-sm text-fg-subtle">Miembros activos</dt>
            <dd className="mt-2 text-2xl font-bold">{metrics.activeMembers}</dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <dt className="text-sm text-fg-subtle">Mensajes enviados</dt>
            <dd className="mt-2 text-2xl font-bold">{metrics.messagesSent}</dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <dt className="text-sm text-fg-subtle">Nuevos miembros</dt>
            <dd className="mt-2 text-2xl font-bold">{metrics.newMembers}</dd>
          </div>
        </dl>
      )}
      <ServerMemberGrowthChart serverId={serverId} period={period} />
      {metrics &&
        !loading &&
        (metrics.daily ? (
          <div className="animate-enter space-y-6">
            <p className="text-sm text-fg-subtle">
              Valores diarios en UTC dentro del período seleccionado; el primer y último día pueden
              ser parciales.
            </p>
            <DailyMetricsChart
              key={`messages-${serverId}-${period}`}
              title="Mensajes por día"
              unit="Mensajes"
              points={metrics.daily.map(({ date, messagesSent }) => ({
                date,
                members: messagesSent,
              }))}
            />
            <DailyMetricsChart
              key={`joins-${serverId}-${period}`}
              title="Nuevos miembros por día"
              unit="Nuevos miembros"
              points={metrics.daily.map(({ date, newMembers }) => ({ date, members: newMembers }))}
            />
          </div>
        ) : (
          <p className="text-fg-subtle">
            El desglose diario de mensajes y nuevos miembros no está disponible.
          </p>
        ))}
    </section>
  );
}
