import type { CSSProperties, ReactNode } from 'react';

import { cx } from './cx';
import { Icon } from './Icon';
import type { IconName } from './Icon';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Si el título encabeza una sección de la página (h2, h3) o es solo texto. */
  titleAs?: 'p' | 'h2' | 'h3';
}

/** Estado vacío: el ícono hace "pop" y el texto entra escalonado. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  titleAs: Title = 'p',
}: EmptyStateProps) {
  return (
    <div className={cx('py-16 text-center', className)}>
      <span className="mx-auto mb-3 grid h-12 w-12 animate-pop place-items-center rounded-2xl bg-white/5 text-fg-faint">
        <Icon name={icon} />
      </span>
      <Title
        className="stagger animate-word-in text-sm font-semibold"
        style={{ '--i': 1 } as CSSProperties}
      >
        {title}
      </Title>
      {description && (
        <p
          className="stagger mt-1 animate-word-in text-xs text-fg-faint"
          style={{ '--i': 2 } as CSSProperties}
        >
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
