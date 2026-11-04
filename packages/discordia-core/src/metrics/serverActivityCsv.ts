import type { ServerActivityMetrics } from '../types/serverActivity';

const COLUMNS = [
  'servidor',
  'periodo',
  'desde_utc',
  'hasta_utc',
  'miembros_activos',
  'mensajes_enviados',
  'nuevos_miembros',
  'hubo_actividad',
];

const csvCell = (value: string | number | boolean): string =>
  `"${String(value).replace(/"/g, '""')}"`;

/** One aggregate row for exactly the window returned by the authorized metrics endpoint. */
export function serverActivityCsv(metrics: ServerActivityMetrics): string {
  const row = [
    metrics.serverId,
    metrics.period,
    metrics.from,
    metrics.to,
    metrics.activeMembers,
    metrics.messagesSent,
    metrics.newMembers,
    metrics.hasActivity,
  ];
  return `${COLUMNS.join(',')}\r\n${row.map(csvCell).join(',')}\r\n`;
}

export function serverActivityCsvFilename(metrics: ServerActivityMetrics): string {
  const safeServerId = metrics.serverId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeDate = metrics.to.slice(0, 10).replace(/[^0-9-]/g, '');
  return `discordia-actividad-${safeServerId}-${metrics.period}-${safeDate}.csv`;
}
