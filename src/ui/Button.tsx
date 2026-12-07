import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { buttonClasses } from './buttonClasses';
import type { ButtonSize, ButtonVariant } from './buttonClasses';
import { cx } from './cx';
import { Spinner } from './Spinner';

export type { ButtonSize, ButtonVariant } from './buttonClasses';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Muestra un spinner, deshabilita el botón y marca aria-busy. */
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      aria-busy={loading || props['aria-busy'] || undefined}
      className={cx(buttonClasses(variant, size), className)}
      disabled={disabled || loading}
      type={type}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}
