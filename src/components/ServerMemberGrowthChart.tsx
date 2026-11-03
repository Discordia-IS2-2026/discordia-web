import { useEffect, useState } from 'react';
import { getUserErrorMessage, memberGrowthCoordinates, serversApi } from '@discordia/core';
import type { MemberGrowth, ServerActivityPeriod } from '@discordia/core';

export function ServerMemberGrowthChart({ serverId, period }: { serverId: string; period: ServerActivityPeriod }) {
  const [growth, setGrowth] = useState<MemberGrowth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setGrowth(null);
    setLoading(true);
    setError(null);
    serversApi.getMemberGrowth(serverId, period, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setGrowth(result); })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(getUserErrorMessage(caught, 'No pudimos cargar la evolución de miembros.'));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [serverId, period]);

  const points = growth?.points ?? [];
  const coordinates = memberGrowthCoordinates(points, 600, 170);
  const line = coordinates.map(({ x, y }) => `${x},${y}`).join(' ');

  return (
    <section className="space-y-3" aria-labelledby="server-member-growth-title">
      <h3 className="text-lg font-bold" id="server-member-growth-title">Evolución de miembros</h3>
      {loading && <p className="text-fg-subtle" role="status">Cargando evolución de miembros…</p>}
      {error && <p className="text-danger-300" role="alert">{error}</p>}
      {growth && !loading && (
        <>
          <svg className="h-auto w-full max-w-[600px] rounded-xl bg-surface-base" viewBox="0 0 600 170" role="img" aria-label={`Evolución diaria de miembros: ${points.length} días`}>
            <line x1="16" y1="154" x2="584" y2="154" stroke="#566071" />
            <polyline points={line} fill="none" stroke="#8ea9ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {coordinates.map(({ x, y }, index) => (
              <circle key={points[index]!.date} cx={x} cy={y} r="3" fill="#b8c7ff">
                <title>{`${points[index]!.date}: ${points[index]!.members} miembros`}</title>
              </circle>
            ))}
          </svg>
          <div className="flex max-w-[600px] justify-between text-xs text-fg-subtle">
            <span>{points[0]?.date}</span><span>{points.at(-1)?.date}</span>
          </div>
          <details className="max-w-[600px]">
            <summary className="cursor-pointer text-sm text-primary-300">Ver miembros por día</summary>
            <table className="mt-2 w-full text-left text-sm">
              <thead><tr><th className="border-b border-white/10 p-2">Fecha (UTC)</th><th className="border-b border-white/10 p-2">Miembros</th></tr></thead>
              <tbody>{points.map(({ date, members }) => (
                <tr key={date}><td className="border-b border-white/10 p-2">{date}</td><td className="border-b border-white/10 p-2">{members}</td></tr>
              ))}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
