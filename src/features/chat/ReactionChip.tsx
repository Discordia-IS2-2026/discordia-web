import { cx } from '../../ui/cx';

interface ReactionChipProps {
  emoji: string;
  count: number;
  /** El usuario actual ya reaccionó con este emoji. */
  mine: boolean;
  onToggle: () => void;
}

/** Reacción con su contador; el número hace "pop" cada vez que cambia. */
export function ReactionChip({ emoji, count, mine, onToggle }: ReactionChipProps) {
  return (
    <button
      aria-pressed={mine}
      className={cx(
        'press flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
        mine
          ? 'border-primary-400/30 bg-primary-500/10 text-primary-200 hover:bg-primary-500/20'
          : 'border-white/10 bg-white/5 text-fg-muted hover:bg-white/10',
      )}
      onClick={onToggle}
      title={mine ? 'Quitar mi reacción' : 'Reaccionar'}
      type="button"
    >
      <span aria-hidden="true">{emoji}</span>
      <span className="inline-block animate-pop" key={count}>
        {count}
      </span>
    </button>
  );
}
