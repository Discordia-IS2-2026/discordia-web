import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cx } from './cx';
import { Spinner } from './Spinner';

const variants = {
  primary: 'bg-primary-500 text-fg shadow-lg shadow-primary-500/20 hover:bg-primary-400',
  secondary: 'bg-white/5 text-fg hover:bg-white/10',
  danger: 'bg-danger-500 text-fg hover:bg-danger-400',
  'success-soft': 'bg-success-500/10 text-success-400 hover:bg-success-500 hover:text-fg',
  'danger-soft': 'bg-danger-500/15 text-danger-400 hover:bg-danger-500 hover:text-fg',
  cta: 'tone-cta button-cta text-fg',
} as const;

const sizes = {
  sm: 'rounded-lg px-3 py-2 text-xs',
  md: 'rounded-xl px-4 py-2.5 text-sm',
  lg: 'rounded-xl px-5 py-3 text-sm',
} as const;

export type ButtonVariant = keyof typeof variants;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: keyof typeof sizes;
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
      aria-busy={loading || undefined}
      className={cx(
        'press inline-flex items-center justify-center gap-2 font-bold transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      type={type}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}
