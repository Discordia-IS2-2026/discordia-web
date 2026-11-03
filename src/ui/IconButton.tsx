import type { ButtonHTMLAttributes } from 'react';

import { cx } from './cx';
import { Icon } from './Icon';
import type { IconName } from './Icon';

const variants = {
  /** Solo el ícono, se aclara al pasar el mouse (headers, panel de usuario). */
  ghost: 'text-fg-muted hover:text-fg',
  /** Ícono con fondo sutil al pasar el mouse (acciones de sidebar, toolbar de mensaje). */
  soft: 'rounded-lg p-1.5 text-fg-muted hover:bg-white/5 hover:text-fg',
  /** Cuadrado con fondo (composer, controles de voz). */
  tile: 'grid h-9 w-9 place-items-center rounded-xl bg-white/5 text-fg-muted hover:text-fg',
  /** Cerrar en paneles de pantalla completa. */
  round:
    'grid h-10 w-10 place-items-center rounded-full border border-white/10 text-fg-muted hover:bg-white/5 hover:text-fg',
  danger:
    'grid h-8 place-items-center rounded-lg bg-danger-500/15 text-danger-400 hover:bg-danger-500 hover:text-fg',
} as const;

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Nombre accesible obligatorio: el botón no tiene texto visible. */
  label: string;
  icon: IconName;
  variant?: keyof typeof variants;
  iconSize?: number;
}

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  iconSize,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      {...props}
      aria-label={label}
      className={cx(
        'shrink-0 transition focus-visible:outline-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
      type={type}
    >
      <Icon name={icon} size={iconSize} />
    </button>
  );
}
