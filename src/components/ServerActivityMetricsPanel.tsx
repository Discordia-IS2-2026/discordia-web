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
    <section aria-labelledby="server-activity-title" className="server-activity-panel">
      <h3 id="server-activity-title">Actividad del servidor</h3>
      <div aria-label="Período de actividad" className="server-activity-periods" role="group">
        {PERIODS.map(({ value, label }) => (
          <button
            aria-pressed={period === value}
            className="secondary-button"
            key={value}
            onClick={() => setPeriod(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {loading && <p role="status">Cargando métricas…</p>}
      {error && <p className="message-error" role="alert">{error}</p>}
      {metrics && !loading && !metrics.hasActivity && (
        <p className="server-activity-empty" role="status">No hubo actividad en este período.</p>
      )}
      {metrics && !loading && metrics.hasActivity && (
        <dl className="server-activity-values">
          <div><dt>Miembros activos</dt><dd>{metrics.activeMembers}</dd></div>
          <div><dt>Mensajes enviados</dt><dd>{metrics.messagesSent}</dd></div>
          <div><dt>Nuevos miembros</dt><dd>{metrics.newMembers}</dd></div>
        </dl>
      )}
      <ServerMemberGrowthChart serverId={serverId} period={period} />
    </section>
  );
}
