import type { ServerActivityMetrics } from '../types/serverActivity';

const csvCell = (value: string | number): string => {
  const text = String(value);
  const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function serverActivityCsv(metrics: ServerActivityMetrics, serverName: string): string {
  const dayCount = { '7d': 7, '30d': 30, '90d': 90 }[metrics.period];
  const days = metrics.daily?.slice(-dayCount);
  if (!days || days.length !== dayCount)
    throw new Error('No está disponible el detalle diario del período seleccionado.');
  if (days.some(({ activeMembers }) => !Number.isSafeInteger(activeMembers) || activeMembers! < 0))
    throw new Error('No está disponible el detalle diario de miembros activos.');
  const rows = days.map(({ date, activeMembers, messagesSent, newMembers }) =>
    [serverName, date.split('-').reverse().join('/'), activeMembers!, messagesSent, newMembers]
      .map(csvCell)
      .join(','),
  );
  return `Servidor,Fecha,Miembros activos,Mensajes enviados,Nuevos miembros\r\n${rows.join('\r\n')}\r\n`;
}

export function serverActivityCsvFilename(
  metrics: ServerActivityMetrics,
  serverName: string,
): string {
  const safeName =
    serverName
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'servidor';
  const safeDate = metrics.to.slice(0, 10).replace(/[^0-9-]/g, '');
  return `discordia-actividad-${safeName}-${metrics.period.replace('d', '-dias')}-${safeDate}.csv`;
}
