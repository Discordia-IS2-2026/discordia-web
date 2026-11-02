import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useToast } from '../../../state/ToastContext';
import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import { useRecentReactions } from '../../../components/messaging/recentEmojis';
import { useAnchoredPosition } from '../useAnchoredPosition';

const EmojiPicker = lazy(() =>
  import('../../../components/messaging/EmojiPicker').then((module) => ({
    default: module.EmojiPicker,
  })),
);
const PICKER_SIZE = { width: 340, height: 420 };

interface ComposerShellProps {
  /** El campo de texto (editable con menciones o textarea). */
  children: ReactNode;
  onSubmit: () => void;
  canSend: boolean;
  /** Hay texto escrito: se muestra Enviar en lugar de Regalo. */
  hasText: boolean;
  disabled: boolean;
  /** Sin permiso de envío o bloqueado: un candado en lugar de Adjuntar. */
  locked: boolean;
  onInsertEmoji: (emoji: string) => void;
  /** Encima del campo (autocompletado de menciones). */
  overlay?: ReactNode;
  footer?: ReactNode;
}

/** Barra de escritura del prototipo, compartida por canales y mensajes directos. */
export function ComposerShell({
  children,
  onSubmit,
  canSend,
  hasText,
  disabled,
  locked,
  onInsertEmoji,
  overlay,
  footer,
}: ComposerShellProps) {
  const toast = useToast();
  const recent = useRecentReactions();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerPosition = useAnchoredPosition(emojiRef, isPickerOpen, PICKER_SIZE);

  useEffect(() => {
    if (!isPickerOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!pickerRef.current?.contains(target) && !emojiRef.current?.contains(target))
        setIsPickerOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isPickerOpen]);

  // TODO(backend): adjuntos y regalos no existen todavía; los botones quedan visibles.
  const notAvailable = (what: string) =>
    toast.show(`${what} todavía no está disponible.`, { key: 'composer-mock' });

  return (
    <div className="relative shrink-0 bg-surface-header px-3 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] md:px-6">
      {overlay}
      <form
        className={cx(
          'field-compact mx-auto flex max-w-[920px] items-end gap-2 rounded-composer bg-field p-2 shadow-inner',
          disabled && 'opacity-70',
        )}
        data-composer=""
        data-disabled={disabled || undefined}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {locked ? (
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center text-fg-faint"
            data-composer-locked=""
          >
            <Icon name="ban" />
          </span>
        ) : (
          <IconButton
            disabled={disabled}
            icon="plus"
            label="Adjuntar archivo"
            onClick={() => notAvailable('Adjuntar archivos')}
            variant="tile"
          />
        )}
        <div className="min-w-0 flex-1">{children}</div>
        {!hasText && (
          <IconButton
            className="p-2"
            disabled={disabled}
            icon="gift"
            label="Regalo"
            onClick={() => notAvailable('Enviar regalos')}
          />
        )}
        <button
          aria-expanded={isPickerOpen}
          aria-haspopup="dialog"
          aria-label="Insertar emoji"
          className="p-2 text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50"
          disabled={disabled}
          onClick={() => setIsPickerOpen((open) => !open)}
          ref={emojiRef}
          type="button"
        >
          <Icon name="smile" />
        </button>
        <button
          // Re-monta al aparecer para que el botón haga "pop".
          key={hasText ? 'ready' : 'idle'}
          aria-label="Enviar"
          className={cx(
            'grid h-9 w-9 shrink-0 animate-pop place-items-center rounded-xl bg-primary-500 text-fg shadow-lg shadow-primary-500/20 transition-colors hover:bg-primary-400 disabled:opacity-50',
            !hasText && 'sr-only',
          )}
          disabled={!canSend}
          type="submit"
        >
          <Icon name="send" size={18} />
        </button>
      </form>
      {footer && (
        <div
          className="mx-auto mt-1 flex max-w-[920px] items-center justify-end gap-3 px-2 text-[11px] text-fg-faint empty:hidden"
          data-composer-footer=""
        >
          {footer}
        </div>
      )}
      {isPickerOpen &&
        pickerPosition &&
        createPortal(
          <div className="fixed z-50" ref={pickerRef} style={pickerPosition}>
            <Suspense fallback={null}>
              <EmojiPicker
                onClose={() => setIsPickerOpen(false)}
                onSelect={(emoji) => {
                  setIsPickerOpen(false);
                  onInsertEmoji(emoji);
                }}
                recentEmojis={recent}
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </div>
  );
}
