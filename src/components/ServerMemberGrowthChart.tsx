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
    <section className="server-member-growth" aria-labelledby="server-member-growth-title">
      <h4 id="server-member-growth-title">Evolución de miembros</h4>
      {loading && <p role="status">Cargando evolución de miembros…</p>}
      {error && <p className="message-error" role="alert">{error}</p>}
      {growth && !loading && (
        <>
          <svg viewBox="0 0 600 170" role="img" aria-label={`Evolución diaria de miembros: ${points.length} días`}>
            <line x1="16" y1="154" x2="584" y2="154" className="server-member-growth-axis" />
            <polyline points={line} fill="none" className="server-member-growth-line" />
            {coordinates.map(({ x, y }, index) => (
              <circle key={points[index]!.date} cx={x} cy={y} r="3" className="server-member-growth-point">
                <title>{`${points[index]!.date}: ${points[index]!.members} miembros`}</title>
              </circle>
            ))}
          </svg>
          <div className="server-member-growth-ends">
            <span>{points[0]?.date}</span><span>{points.at(-1)?.date}</span>
          </div>
          <details>
            <summary>Ver miembros por día</summary>
            <table>
              <thead><tr><th>Fecha (UTC)</th><th>Miembros</th></tr></thead>
              <tbody>{points.map(({ date, members }) => (
                <tr key={date}><td>{date}</td><td>{members}</td></tr>
              ))}</tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
