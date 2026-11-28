import { useEffect, useState } from 'react';
import { getUserErrorMessage, serversApi } from '@discordia/core';
import type { MemberGrowth, ServerActivityPeriod } from '@discordia/core';
import { DailyMetricsChart } from './DailyMetricsChart';
import { ListStatus } from '../features/admin/AdminSection';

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
  const [attempt, setAttempt] = useState(0);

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
  }, [serverId, period, attempt]);

  return (
    <>
      <ListStatus
        isLoading={loading}
        error={error}
        loadingLabel="Cargando evolución de miembros…"
        onRetry={() => setAttempt((value) => value + 1)}
      />
      {growth && !loading && (
        <div className="animate-enter">
          <DailyMetricsChart
            key={`${serverId}-${period}`}
            points={growth.points}
            title="Evolución de miembros"
            unit="Miembros"
            chartLabel="Evolución diaria de miembros"
          />
        </div>
      )}
    </>
  );
}
