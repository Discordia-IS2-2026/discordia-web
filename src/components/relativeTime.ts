// Corto para minutos y horas ("hace 5 min"), largo para días ("ayer", "hace 4 días").
const short = new Intl.RelativeTimeFormat('es', { numeric: 'auto', style: 'short' });
const long = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['minute', 60],
  ['hour', 60 * 60],
  ['day', 24 * 60 * 60],
];

/**
 * "ahora", "hace 5 min", "hace 3 h", "ayer", "hace 4 días". Más de 30 días: la
 * fecha. El historial solo trae los últimos 30 días, así que casi nunca llega ahí.
 */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const elapsed = Math.abs(seconds);
  if (elapsed < 60) return short.format(0, 'second');
  if (elapsed >= 30 * 24 * 60 * 60) {
    return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  }
  const [unit, size] = [...UNITS].reverse().find(([, unitSeconds]) => elapsed >= unitSeconds)!;
  return (unit === 'day' ? long : short).format(Math.trunc(seconds / size), unit);
}
