import { useEffect, useState } from 'react';
import { getUserErrorMessage, memberGrowthCoordinates, serversApi } from '@discordia/core';
import type { MemberGrowth, ServerActivityPeriod } from '@discordia/core';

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
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setGrowth(null);
    setActiveIndex(null);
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

  const points = growth?.points ?? [];
  const coordinates = memberGrowthCoordinates(points, 552, 170).map(({ x, y }) => ({
    x: x + 48,
    y: y + 16,
  }));
  const maxMembers = Math.max(1, ...points.map(({ members }) => members));
  const ticks = [
    ...new Set(Array.from({ length: 5 }, (_, index) => Math.round((maxMembers * index) / 4))),
  ];
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const activeCoordinate = activeIndex === null ? null : coordinates[activeIndex];
  const line = coordinates.map(({ x, y }) => `${x},${y}`).join(' ');

  return (
    <section className="space-y-3" aria-labelledby="server-member-growth-title">
      <h3 className="text-lg font-bold" id="server-member-growth-title">
        Evolución de miembros
      </h3>
      {loading && (
        <p className="text-fg-subtle" role="status">
          Cargando evolución de miembros…
        </p>
      )}
      {error && (
        <p className="text-danger-300" role="alert">
          {error}
        </p>
      )}
      {growth && !loading && (
        <>
          <div className="relative max-w-[600px]">
            <svg
              className="h-auto w-full rounded-xl bg-surface-base"
              viewBox="0 0 600 220"
              role="img"
              aria-label={`Evolución diaria de miembros: ${points.length} días`}
              onMouseLeave={() => setActiveIndex(null)}
            >
              <text x="64" y="18" fill="#b8c7ff" fontSize="12">
                Miembros
              </text>
              {ticks.map((value) => {
                const y = 170 - (value / maxMembers) * 138;
                return (
                  <g key={value}>
                    <line x1="64" y1={y} x2="584" y2={y} stroke="#566071" strokeOpacity="0.4" />
                    <text
                      x="58"
                      y={y}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fill="#b8c7ff"
                      fontSize="11"
                    >
                      {value}
                    </text>
                  </g>
                );
              })}
              <line x1="64" y1="32" x2="64" y2="170" stroke="#566071" />
              <line x1="64" y1="170" x2="584" y2="170" stroke="#566071" />
              <text x="64" y="190" fill="#b8c7ff" fontSize="11">
                {points[0]?.date}
              </text>
              {points.length > 1 && (
                <text x="584" y="190" textAnchor="end" fill="#b8c7ff" fontSize="11">
                  {points.at(-1)?.date}
                </text>
              )}
              <text x="324" y="210" textAnchor="middle" fill="#b8c7ff" fontSize="12">
                Fecha (UTC)
              </text>
              <polyline
                points={line}
                fill="none"
                stroke="#8ea9ff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {activeCoordinate && (
                <g pointerEvents="none">
                  <line
                    x1={activeCoordinate.x}
                    y1="32"
                    x2={activeCoordinate.x}
                    y2="170"
                    stroke="#b8c7ff"
                    strokeDasharray="4 4"
                  />
                  <line
                    x1="64"
                    y1={activeCoordinate.y}
                    x2="584"
                    y2={activeCoordinate.y}
                    stroke="#b8c7ff"
                    strokeDasharray="4 4"
                  />
                </g>
              )}
              {coordinates.map(({ x, y }, index) => (
                <g
                  key={points[index]!.date}
                  tabIndex={0}
                  aria-label={`${points[index]!.date}: ${points[index]!.members} miembros`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onBlur={() => setActiveIndex(null)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setActiveIndex(null);
                  }}
                >
                  <rect
                    x={index === 0 ? 64 : (coordinates[index - 1]!.x + x) / 2}
                    y="32"
                    width={
                      (index === coordinates.length - 1
                        ? 584
                        : (x + coordinates[index + 1]!.x) / 2) -
                      (index === 0 ? 64 : (coordinates[index - 1]!.x + x) / 2)
                    }
                    height="138"
                    fill="transparent"
                  />
                  <circle cx={x} cy={y} r={activeIndex === index ? 5 : 3} fill="#b8c7ff">
                    <title>{`${points[index]!.date}: ${points[index]!.members} miembros`}</title>
                  </circle>
                </g>
              ))}
            </svg>
            {activePoint && (
              <div
                role="tooltip"
                className="pointer-events-none absolute right-2 top-2 rounded-lg border border-white/20 bg-surface-base px-3 py-2 text-xs shadow-lg"
              >
                <div>Fecha (UTC): {activePoint.date}</div>
                <div>Miembros: {activePoint.members}</div>
              </div>
            )}
          </div>
          <details className="max-w-[600px]">
            <summary className="cursor-pointer text-sm text-primary-300">
              Ver miembros por día
            </summary>
            <table className="mt-2 w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="border-b border-white/10 p-2">Fecha (UTC)</th>
                  <th className="border-b border-white/10 p-2">Miembros</th>
                </tr>
              </thead>
              <tbody>
                {points.map(({ date, members }) => (
                  <tr key={date}>
                    <td className="border-b border-white/10 p-2">{date}</td>
                    <td className="border-b border-white/10 p-2">{members}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
