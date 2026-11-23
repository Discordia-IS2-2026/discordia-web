import type { ResolvedEmoji } from '@discordia/core';

import { cx } from '../../ui/cx';

interface CustomEmojiImageProps {
  name: string;
  /** undefined mientras se resuelve, null si no existe: se muestra `:nombre:`. */
  emoji: ResolvedEmoji | null | undefined;
  /** Solo emojis en el texto: un mensaje de puros emojis los muestra grandes. */
  jumbo?: boolean;
  /** En una reacción va más chico que en el texto. */
  reaction?: boolean;
  className?: string;
}

/**
 * Imagen de un emoji personalizado dentro de un mensaje o una reacción. Los
 * eliminados se siguen viendo (CA3): servers devuelve la imagen igual.
 */
export function CustomEmojiImage({
  name,
  emoji,
  jumbo,
  reaction,
  className,
}: CustomEmojiImageProps) {
  if (!emoji) return <span className={className}>:{name}:</span>;
  return (
    <img
      alt={`:${emoji.name}:`}
      className={cx(
        'inline-block object-contain align-text-bottom',
        jumbo ? 'h-20 w-20' : reaction ? 'h-6 w-6' : 'h-8 w-8',
        className,
      )}
      data-custom-emoji={emoji.id}
      draggable={false}
      src={emoji.url}
      title={`:${emoji.name}:`}
    />
  );
}
