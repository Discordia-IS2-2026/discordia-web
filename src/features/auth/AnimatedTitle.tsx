import type { CSSProperties } from 'react';

import { cx } from '../../ui/cx';

interface AnimatedTitleProps {
  text: string;
  id?: string;
  className?: string;
}

/** Título que entra palabra por palabra (como la pantalla de username). */
export function AnimatedTitle({ text, id, className }: AnimatedTitleProps) {
  return (
    <h1 aria-label={text} className={cx('break-words', className)} id={id}>
      {text.split(' ').map((word, index) => (
        <span
          aria-hidden="true"
          className="stagger me-[0.28em] inline-block animate-word-in [--stagger-delay:350ms]"
          key={index}
          style={{ '--i': index } as CSSProperties}
        >
          {word}
        </span>
      ))}
    </h1>
  );
}
