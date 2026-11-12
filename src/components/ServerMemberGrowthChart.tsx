import { useEffect, useState } from 'react';
import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { MemberGrowth, ServerActivityPeriod } from '@discordia/core';
import { DailyMetricsChart } from './DailyMetricsChart';

export function ServerMemberGrowthChart({
  serverId,
  period,
}: {
  serverId: string;
  period: ServerActivityPeriod;
}) {
  const [growth, setGrowth] = useState<MemberGrowth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setGrowth(null);

    setLoading(true);
    setError(null);
    serversApi
      .getMemberGrowth(serverId, period, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setGrowth(result);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setError(getUserErrorMessage(caught, 'No pudimos cargar la evolución de miembros.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [serverId, period]);

  return (
    <>
      {loading && <p role="status">Cargando evolución de miembros…</p>}
      {error && <p role="alert">{error}</p>}
      {growth && !loading && (
        <DailyMetricsChart
          key={`${serverId}-${period}`}
          points={growth.points}
          title="Evolución de miembros"
          unit="Miembros"
          chartLabel="Evolución diaria de miembros"
        />
      )}
    </>
  );
}
