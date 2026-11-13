import { useId } from 'react';
import type { ReactNode } from 'react';

import { Button } from './Button';
import type { ButtonVariant } from './Button';
import { cx } from './cx';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { Modal } from './Modal';

const tones = {
  danger: { tile: 'bg-danger-500/10 text-danger-400', button: 'danger' },
  warning: { tile: 'bg-warning-500/10 text-warning-400', button: 'danger' },
  primary: { tile: 'bg-primary-500/10 text-primary-300', button: 'primary' },
  success: { tile: 'bg-success-500/10 text-success-400', button: 'primary' },
} satisfies Record<string, { tile: string; button: ButtonVariant }>;

interface ConfirmDialogProps {
  title: ReactNode;
  description: ReactNode;
  icon: IconName;
  tone?: keyof typeof tones;
  confirmLabel: string;
  /** Texto del botón mientras la acción está en curso. */
  pendingLabel?: string;
  cancelLabel?: string;
  pending?: boolean;
  /** Error de la última confirmación: se muestra y el botón pasa a "Reintentar". */
  error?: string | null;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  /** Sensitive actions can require explicit dismissal. */
  dismissible?: boolean;
  /** Campos extra (p. ej. el motivo de un veto). */
  children?: ReactNode;
}

/**
 * Confirmación de una acción sensible. Es presentacional: el estado de carga y
 * el error los maneja quien la abre (ver useModerationAction).
 */
export function ConfirmDialog({
  title,
  description,
  icon,
  tone = 'danger',
  confirmLabel,
  pendingLabel,
  cancelLabel = 'Cancelar',
  pending = false,
  error,
  confirmDisabled = false,
  onConfirm,
  onClose,
  dismissible,
  children,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <Modal
      busy={pending}
      describedBy={descriptionId}
      labelledBy={titleId}
      onClose={onClose}
      dismissible={dismissible}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && !confirmDisabled) onConfirm();
        }}
      >
        <div
          className={cx(
            'mb-4 grid h-12 w-12 animate-pop place-items-center rounded-2xl',
            tones[tone].tile,
          )}
        >
          <Icon name={icon} />
        </div>
        <h2 className="text-lg font-extrabold" id={titleId}>
          {title}
        </h2>
        <div className="mt-2 text-sm leading-5 text-fg-subtle" id={descriptionId}>
          {description}
        </div>
        {children && <div className="mt-4">{children}</div>}
        {error && (
          <p
            className="mt-4 animate-enter rounded-xl bg-danger-500/10 px-3 py-2 text-sm text-danger-300"
            role="alert"
          >
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button disabled={pending} onClick={onClose} size="lg" variant="secondary">
            {cancelLabel}
          </Button>
          <Button
            disabled={confirmDisabled}
            loading={pending}
            size="lg"
            type="submit"
            variant={tones[tone].button}
          >
            {pending ? (pendingLabel ?? confirmLabel) : error ? 'Reintentar' : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
