import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useToast } from '../../../state/ToastContext';
import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import { useRecentReactions } from '../../../components/messaging/recentEmojis';
import { checkAttachments, formatMegabytes } from '../../premium/attachmentLimits';
import { useCustomEmojiPicker } from '../../premium/customEmojis';
import { usePremium } from '../../premium/PremiumContext';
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
  /** Barra pegada arriba del campo (p. ej. "Respondiendo a …"). */
  banner?: ReactNode;
  footer?: ReactNode;
  /** "Está escribiendo…": va en el margen de abajo, sin mover el layout. */
  typing?: ReactNode;
  /** Canales: ocupa todo el ancho, alineada con los mensajes. */
  fullWidth?: boolean;
  /** Canales: el "+" abre un menú con "Subir un archivo" y "Crear encuesta". */
  onCreatePoll?: () => void;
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
  banner,
  footer,
  typing,
  fullWidth = false,
  onCreatePoll,
}: ComposerShellProps) {
  const toast = useToast();
  const { isPremium, openPremium } = usePremium();
  const customEmojis = useCustomEmojiPicker();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recent = useRecentReactions();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerPosition = useAnchoredPosition(emojiRef, isPickerOpen, PICKER_SIZE);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPlusMenuOpen) return;
    const close = (event: MouseEvent) => {
      if (!plusMenuRef.current?.contains(event.target as Node)) setIsPlusMenuOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setIsPlusMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [isPlusMenuOpen]);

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

  // Validación de UX antes de subir: discordia-media tiene que rechazar igual
  // los archivos que superen el límite del plan (10 MB estándar, 50 MB Premium).
  const onFilesPicked = (files: FileList | null) => {
    if (!files?.length) return;
    const check = checkAttachments(files, isPremium);
    if (!check.ok && check.reason === 'needs-premium') {
      toast.show(
        `"${check.file.name}" supera los ${formatMegabytes(check.limitBytes)}. Con Premium podés subir archivos de hasta 50 MB.`,
        {
          tone: 'error',
          key: 'attachment-limit',
          duration: 6000,
          action: { label: 'Hacete Premium', onClick: openPremium },
        },
      );
      return;
    }
    if (!check.ok) {
      toast.show(`"${check.file.name}" supera el máximo de ${formatMegabytes(check.limitBytes)}.`, {
        tone: 'error',
        key: 'attachment-limit',
      });
      return;
    }
    // TODO(backend): messaging todavía no acepta adjuntos en los mensajes.
    toast.show('Adjuntar archivos todavía no está disponible.', { key: 'composer-mock' });
  };

  return (
    <div
      className={cx(
        'relative shrink-0 bg-surface-header pt-3 pb-[max(14px,env(safe-area-inset-bottom))]',
        fullWidth ? 'px-4' : 'px-3 md:px-6',
      )}
    >
      {overlay}
      {banner && <div className={cx(!fullWidth && 'mx-auto max-w-[920px]')}>{banner}</div>}
      <form
        className={cx(
          'field-compact flex items-end gap-2 rounded-composer bg-field p-2 shadow-inner',
          !fullWidth && 'mx-auto max-w-[920px]',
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
        ) : onCreatePoll ? (
          <div className="relative shrink-0" ref={plusMenuRef}>
            <IconButton
              aria-expanded={isPlusMenuOpen}
              aria-haspopup="menu"
              disabled={disabled}
              icon="plus"
              label="Más opciones"
              onClick={() => setIsPlusMenuOpen((open) => !open)}
              variant="tile"
            />
            {isPlusMenuOpen && (
              <div
                className="absolute bottom-full left-0 z-30 mb-2 w-56 animate-enter rounded-xl border border-white/10 bg-surface-raised p-1.5 shadow-2xl"
                role="menu"
              >
                <button
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-fg-secondary transition hover:bg-white/5 hover:text-fg"
                  onClick={() => {
                    setIsPlusMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Icon name="plus" size={18} />
                  Subir un archivo
                </button>
                <button
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-fg-secondary transition hover:bg-white/5 hover:text-fg"
                  onClick={() => {
                    setIsPlusMenuOpen(false);
                    onCreatePoll();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Icon name="poll" size={18} />
                  Crear encuesta
                </button>
              </div>
            )}
          </div>
        ) : (
          <IconButton
            disabled={disabled}
            icon="plus"
            label="Adjuntar archivo"
            onClick={() => fileInputRef.current?.click()}
            variant="tile"
          />
        )}
        <input
          // Los tipos que acepta discordia-media para "attachment".
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="hidden"
          data-testid="composer-file-input"
          multiple
          onChange={(event) => {
            onFilesPicked(event.target.files);
            event.target.value = '';
          }}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />
        <div className="min-w-0 flex-1">{children}</div>
        {!hasText && (
          <IconButton
            className="p-2"
            disabled={disabled}
            icon="gift"
            label="Regalo"
            onClick={openPremium}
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
          className={cx(
            'mt-1 flex items-center justify-end gap-3 px-2 text-[11px] text-fg-faint empty:hidden',
            !fullWidth && 'mx-auto max-w-[920px]',
          )}
          data-composer-footer=""
        >
          {footer}
        </div>
      )}
      {typing && (
        <div
          className={cx(
            'pointer-events-none absolute inset-x-0 bottom-0 px-6',
            !fullWidth && 'md:px-8',
          )}
        >
          <div className={cx(!fullWidth && 'mx-auto max-w-[920px]')}>{typing}</div>
        </div>
      )}
      {isPickerOpen &&
        pickerPosition &&
        createPortal(
          <div className="fixed z-50" ref={pickerRef} style={pickerPosition}>
            <Suspense fallback={null}>
              <EmojiPicker
                custom={customEmojis}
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
