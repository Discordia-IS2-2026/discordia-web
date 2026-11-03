import { useEffect, useState } from 'react';
import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { ServerActivityMetrics, ServerActivityPeriod } from '@discordia/core';
import { ServerMemberGrowthChart } from './ServerMemberGrowthChart';

const PERIODS: { value: ServerActivityPeriod; label: string }[] = [
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: '90d', label: '90 días' },
];

export function ServerActivityMetricsPanel({ serverId }: { serverId: string }) {
  const [period, setPeriod] = useState<ServerActivityPeriod>('7d');
  const [metrics, setMetrics] = useState<ServerActivityMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setMetrics(null);
    setError(null);
    serversApi.getActivityMetrics(serverId, period, controller.signal)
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
  }, [serverId, period]);

  return (
    <section aria-labelledby="server-activity-title" className="space-y-6">
      <h2 className="text-2xl font-extrabold" id="server-activity-title">Actividad del servidor</h2>
      <div aria-label="Período de actividad" className="flex flex-wrap gap-2" role="group">
        {PERIODS.map(({ value, label }) => (
          <button
            aria-pressed={period === value}
            className={period === value
              ? 'rounded-xl bg-primary-500 px-4 py-2 text-sm font-bold text-fg'
              : 'rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-fg-subtle hover:text-fg'}
            key={value}
            onClick={() => setPeriod(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {loading && <p role="status">Cargando métricas…</p>}
      {error && <p className="text-danger-300" role="alert">{error}</p>}
      {metrics && !loading && !metrics.hasActivity && (
        <p className="text-fg-subtle" role="status">No hubo actividad en este período.</p>
      )}
      {metrics && !loading && metrics.hasActivity && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><dt className="text-sm text-fg-subtle">Miembros activos</dt><dd className="mt-2 text-2xl font-bold">{metrics.activeMembers}</dd></div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><dt className="text-sm text-fg-subtle">Mensajes enviados</dt><dd className="mt-2 text-2xl font-bold">{metrics.messagesSent}</dd></div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><dt className="text-sm text-fg-subtle">Nuevos miembros</dt><dd className="mt-2 text-2xl font-bold">{metrics.newMembers}</dd></div>
        </dl>
      )}
      <ServerMemberGrowthChart serverId={serverId} period={period} />
    </section>
  );
}
