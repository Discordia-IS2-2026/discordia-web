import type { ReactNode } from 'react';

import { cx } from './cx';

interface CountBadgeProps {
  count: number;
  /** Texto para lectores de pantalla, p. ej. "5 mensajes sin leer". */
  label?: string;
  className?: string;
}

/** Contador rojo de no leídos (canales, DMs). */
export function CountBadge({ count, label, className }: CountBadgeProps) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={label}
      className={cx(
        'rounded-full bg-danger-500 px-2 py-0.5 text-[10px] font-bold text-fg',
        className,
      )}
      role={label ? 'status' : undefined}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

const tagTones = {
  danger: 'bg-danger-500/10 text-danger-300',
  primary: 'bg-primary-500/10 text-primary-300',
  success: 'bg-success-500/10 text-success-300',
  warning: 'bg-warning-500/10 text-warning-300',
  neutral: 'bg-white/5 text-fg',
} as const;

interface TagProps {
  children: ReactNode;
  tone?: keyof typeof tagTones;
  className?: string;
}

/** Etiqueta chica: roles en el perfil, filtros de búsqueda, conexiones. */
export function Tag({ children, tone = 'neutral', className }: TagProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold',
        tagTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
