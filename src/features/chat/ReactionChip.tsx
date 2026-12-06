import { parseCustomEmojiToken, useResolvedEmojis } from '@discordia/core';

import { CustomEmojiImage } from '../../components/messaging/CustomEmojiImage';
import { Icon } from '../../ui/Icon';
import { cx } from '../../ui/cx';

interface ReactionChipProps {
  emoji: string;
  count: number;
  /** El usuario actual ya reaccionó con este emoji. */
  mine: boolean;
  onToggle: () => void;
  /** Sin poder sumar reacciones (aislado): se deshabilita salvo para quitar la propia. */
  disabled?: boolean;
  locked?: boolean;
  disabledReason?: string;
}

/** Reacción con su contador; el número hace "pop" cada vez que cambia. */
export function ReactionChip({
  emoji,
  count,
  mine,
  onToggle,
  disabled = false,
  locked = false,
  disabledReason,
}: ReactionChipProps) {
  // Emoji personalizado (`<:nombre:id>`): se dibuja su imagen, aunque ya esté eliminado.
  const custom = parseCustomEmojiToken(emoji);
  const resolved = useResolvedEmojis(custom ? [custom.id] : []);
  return (
    <button
      aria-pressed={mine}
      className={cx(
        'press flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
        mine
          ? 'border-primary-400/30 bg-primary-500/10 text-primary-200 hover:bg-primary-500/20'
          : 'border-white/10 bg-white/5 text-fg-muted hover:bg-white/10',
        disabled && 'cursor-not-allowed opacity-50 hover:bg-white/5',
      )}
      disabled={disabled}
      onClick={onToggle}
      title={disabled ? disabledReason : mine ? 'Quitar mi reacción' : 'Reaccionar'}
      type="button"
    >
      <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center">
        {custom ? (
          <CustomEmojiImage emoji={resolved[custom.id]} name={custom.name} reaction />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-base leading-none"
          >
            {emoji}
          </span>
        )}
        {locked && (
          <span className="absolute -right-1 -bottom-1">
            <Icon name="lock" size={10} />
          </span>
        )}
      </span>
      <span className="inline-block animate-pop" key={count}>
        {count}
      </span>
    </button>
  );
}
