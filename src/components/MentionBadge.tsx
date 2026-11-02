import { cx } from '../ui/cx';
import { formatMentionCount, mentionCountLabel } from './mentionCount';

interface MentionBadgeProps {
  count: number;
  /** Posición según dónde va: ícono del servidor, fila del canal o conversación de DM. */
  className?: string;
  /** Texto accesible; por defecto "N menciones" (los DMs usan "N mensajes sin leer"). */
  label?: (count: number) => string;
}

/** Badge rojo con un contador (menciones o DMs sin leer). No se muestra en 0. */
export function MentionBadge({ count, className, label = mentionCountLabel }: MentionBadgeProps) {
  if (count <= 0) return null;

  return (
    <span
      aria-label={label(count)}
      className={cx(
        'min-w-5 rounded-full bg-danger-500 px-1.5 py-0.5 text-center text-[10px] leading-none font-bold text-fg',
        className,
      )}
      data-mention-badge=""
      role="img"
    >
      {formatMentionCount(count)}
    </span>
  );
}
