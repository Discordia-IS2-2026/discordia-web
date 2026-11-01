import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

import { cx } from './cx';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type FieldState = 'idle' | 'valid' | 'invalid';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string;
  /** Oculta la etiqueta (sigue disponible para lectores de pantalla). */
  hideLabel?: boolean;
  icon?: IconName;
  /** Mensaje bajo el campo; con `state` invalid se anuncia como error. */
  message?: ReactNode;
  state?: FieldState;
  /** Versión para zonas de uso constante (búsqueda, filtros). */
  compact?: boolean;
  trailing?: ReactNode;
}

/** Campo de texto con los estados de foco y validación de la pantalla de username. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hideLabel, icon, message, state = 'idle', compact, trailing, className, id, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className={cx('grid gap-1.5', className)}>
      <label
        className={cx(
          hideLabel ? 'sr-only' : 'text-xs font-bold tracking-wider text-fg-subtle uppercase',
        )}
        htmlFor={inputId}
      >
        {label}
      </label>
      <div
        className={cx(
          'flex items-center gap-2 px-3 text-fg-subtle',
          compact ? 'field-compact rounded-xl bg-white/5 py-2.5' : 'field bg-surface-sunken py-2',
        )}
        data-state={state === 'idle' ? undefined : state}
      >
        {icon && <Icon name={icon} />}
        <input
          {...props}
          aria-describedby={message ? messageId : undefined}
          aria-invalid={state === 'invalid' || undefined}
          className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-faint"
          id={inputId}
          ref={ref}
        />
        {trailing}
      </div>
      {message && (
        <p
          aria-live="polite"
          className={cx(
            'text-xs transition-colors',
            state === 'invalid'
              ? 'text-danger-300'
              : state === 'valid'
                ? 'text-success-400'
                : 'text-fg-subtle',
          )}
          id={messageId}
        >
          {message}
        </p>
      )}
    </div>
  );
});
