import { formatMentionCount, mentionCountLabel } from './mentionCount';

interface MentionBadgeProps {
  count: number;
  /** Posición según dónde va: ícono del servidor o fila del canal. */
  className: string;
}

/** Badge rojo con las menciones sin leer. No se muestra en 0. */
export function MentionBadge({ count, className }: MentionBadgeProps) {
  if (count <= 0) return null;

  return (
    <span
      aria-label={mentionCountLabel(count)}
      className={`mention-count-badge ${className}`}
      role="img"
    >
      {formatMentionCount(count)}
    </span>
  );
}
