import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { ATTACHMENT_ACCEPT, formatFileSize, isVideoAttachment } from '@discordia/core';
import type { AttachmentFile, Gif } from '@discordia/core';

import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import type { ComposerPickerTab } from '../../../components/messaging/ComposerPicker';
import { useRecentReactions } from '../../../components/messaging/recentEmojis';
import { useCustomEmojiPicker } from '../../premium/customEmojis';
import { useAnchoredPosition } from '../useAnchoredPosition';

const ComposerPicker = lazy(() =>
  import('../../../components/messaging/ComposerPicker').then((module) => ({
    default: module.ComposerPicker,
  })),
);
// Un solo popup (Emojis · Personalizados · GIFs): el tamaño del más grande.
const PICKER_SIZE = { width: 420, height: 500 };

/** La última pestaña usada se recuerda durante la sesión, como en Discord. */
let lastPickerTab: ComposerPickerTab = 'emoji';

interface ComposerShellProps {
  /** El campo de texto (editable con menciones o textarea). */
  children: ReactNode;
  onSubmit: () => void;
  canSend: boolean;
  /** Hay texto escrito: aparece el botón Enviar. */
  hasText: boolean;
  disabled: boolean;
  /** Sin permiso de envío o bloqueado: un candado en lugar de Adjuntar. */
  locked: boolean;
  /**
   * Aislado temporalmente: el candado va en el amarillo de aviso y tocar la barra
   * o el botón de emojis llama a esta función (muestra por qué no puede escribir) en vez de
   * no hacer nada. Los botones quedan deshabilitados (aria-disabled).
   */
  onBlockedAttempt?: () => void;
  /**
   * Hay algo escrito pero no se puede enviar por el contenido (p. ej. pasado del largo
   * máximo): el botón Enviar queda con aria-disabled y se ve deshabilitado, pero tocarlo
   * (o enviar el formulario) llama a esta función, que avisa por qué, en vez de enviar.
   * Como onBlockedAttempt, pero solo para enviar: adjuntar y emojis siguen igual.
   */
  onBlockedSend?: () => void;
  onInsertEmoji: (emoji: string) => void;
  /** Encima del campo (autocompletado de menciones). */
  overlay?: ReactNode;
  /** Barra pegada arriba del campo (p. ej. "Respondiendo a …"). */
  banner?: ReactNode;
  /** Vista previa del mensaje con formato, arriba del campo. */
  preview?: ReactNode;
  footer?: ReactNode;
  /** "Está escribiendo…": va en el margen de abajo, sin mover el layout. */
  typing?: ReactNode;
  /** Canales: ocupa todo el ancho, alineada con los mensajes. */
  fullWidth?: boolean;
  /** Canales: el "+" abre un menú con "Subir un archivo" y "Crear encuesta". */
  onCreatePoll?: () => void;
  /** Archivos elegidos para el próximo envío (se muestran arriba del campo). */
  attachments?: AttachmentFile[];
  /** Archivos elegidos, pegados o soltados: el composer los valida (useComposerAttachments). */
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  /** Elegir un GIF lo manda en el acto (sin el texto escrito). Sin esto no hay pestaña GIFs. */
  onSendGif?: (gif: Gif) => void;
}

/** Bandeja de adjuntos pendientes de envío: miniatura o ícono, nombre, tamaño y quitar. */
function AttachmentTray({
  attachments,
  onRemove,
}: {
  attachments: AttachmentFile[];
  onRemove?: (id: string) => void;
}) {
  return (
    <ul
      aria-label="Archivos adjuntos"
      className="mb-2 flex flex-wrap gap-2"
      data-composer-attachments=""
    >
      {attachments.map((item) => (
        <li
          className="relative flex w-44 items-center gap-2 rounded-xl bg-field p-2 shadow-inner"
          key={item.id}
        >
          {item.previewUrl ? (
            <img
              alt=""
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
              src={item.previewUrl}
            />
          ) : (
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-header text-fg-subtle">
              <Icon name={isVideoAttachment(item.contentType) ? 'video' : 'file'} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-fg" title={item.name}>
              {item.name}
            </span>
            <span className="block text-[11px] text-fg-faint">
              {formatFileSize(item.sizeBytes)}
            </span>
          </span>
          {onRemove && (
            <button
              aria-label={`Quitar ${item.name}`}
              className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-danger-500 text-fg shadow focus-visible:outline-2 focus-visible:outline-primary-300"
              onClick={() => onRemove(item.id)}
              type="button"
            >
              <Icon name="x" size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Barra de escritura del prototipo, compartida por canales y mensajes directos. */
export function ComposerShell({
  children,
  onSubmit,
  canSend,
  hasText,
  disabled,
  locked,
  onBlockedAttempt,
  onBlockedSend,
  onInsertEmoji,
  overlay,
  banner,
  preview,
  footer,
  typing,
  fullWidth = false,
  onCreatePoll,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
  onSendGif,
}: ComposerShellProps) {
  const customEmojis = useCustomEmojiPicker();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recent = useRecentReactions();
  // Pestaña abierta del popup de emojis/GIFs (null = cerrado).
  const [pickerTab, setPickerTab] = useState<ComposerPickerTab | null>(null);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerPosition = useAnchoredPosition(emojiRef, pickerTab !== null, PICKER_SIZE);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  // Sin permiso de envío (locked) no hay GIFs: se mandan en el acto.
  const sendGif = locked ? undefined : onSendGif;

  const changePickerTab = (tab: ComposerPickerTab) => {
    lastPickerTab = tab;
    setPickerTab(tab);
  };
  const closePicker = (refocus = false) => {
    setPickerTab(null);
    if (refocus) emojiRef.current?.focus();
  };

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
    if (pickerTab === null) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!pickerRef.current?.contains(target) && !emojiRef.current?.contains(target))
        setPickerTab(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [pickerTab]);

  const onDrop = (event: DragEvent) => {
    if (!onAddFiles || disabled || !event.dataTransfer.files.length) return;
    event.preventDefault();
    onAddFiles(Array.from(event.dataTransfer.files));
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
      {preview && <div className={cx(!fullWidth && 'mx-auto max-w-[920px]')}>{preview}</div>}
      {attachments.length > 0 && (
        <div className={cx(!fullWidth && 'mx-auto max-w-[920px]')}>
          <AttachmentTray attachments={attachments} onRemove={onRemoveAttachment} />
        </div>
      )}
      <form
        className={cx(
          'field-compact flex items-end gap-2 rounded-composer bg-field p-2 shadow-inner',
          !fullWidth && 'mx-auto max-w-[920px]',
          disabled && 'opacity-70',
        )}
        data-composer=""
        data-disabled={disabled || undefined}
        data-timeout-blocked={onBlockedAttempt ? '' : undefined}
        onClick={(event) => {
          // Un toque en el fondo de la barra (no en un botón ni en el campo).
          if (onBlockedAttempt && event.target === event.currentTarget) onBlockedAttempt();
        }}
        onDragOver={(event) => {
          if (onAddFiles && !disabled) event.preventDefault();
        }}
        onDrop={onDrop}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (!canSend && onBlockedSend) onBlockedSend();
          else onSubmit();
        }}
      >
        {locked ? (
          <span
            aria-hidden="true"
            className={cx(
              'grid h-9 w-9 shrink-0 place-items-center',
              onBlockedAttempt ? 'text-warning-300' : 'text-fg-faint',
            )}
            data-composer-locked=""
            onClick={onBlockedAttempt}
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
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-fg-secondary transition hover:bg-white/5 hover:text-fg disabled:opacity-50"
                  disabled={!onAddFiles}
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
            disabled={disabled || !onAddFiles}
            icon="plus"
            label="Adjuntar archivo"
            onClick={() => fileInputRef.current?.click()}
            variant="tile"
          />
        )}
        <input
          // Los tipos que acepta discordia-media para "attachment".
          accept={ATTACHMENT_ACCEPT}
          className="hidden"
          data-testid="composer-file-input"
          multiple
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            if (files.length > 0) onAddFiles?.(files);
            event.target.value = '';
          }}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />
        <div className="min-w-0 flex-1">{children}</div>
        <button
          aria-disabled={onBlockedAttempt ? true : undefined}
          aria-expanded={pickerTab !== null}
          aria-haspopup="dialog"
          aria-label="Emojis y GIFs"
          className={cx(
            'p-2 text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50',
            onBlockedAttempt && 'opacity-50',
          )}
          disabled={disabled && !onBlockedAttempt}
          onClick={
            onBlockedAttempt ??
            (() => {
              if (pickerTab === null) {
                const remembered = lastPickerTab === 'gif' && !sendGif ? 'emoji' : lastPickerTab;
                setPickerTab(remembered);
              } else closePicker();
            })
          }
          ref={emojiRef}
          title="Emojis y GIFs"
          type="button"
        >
          <Icon name="smile" />
        </button>
        <button
          // Re-monta al aparecer para que el botón haga "pop".
          key={hasText ? 'ready' : 'idle'}
          aria-label="Enviar"
          aria-disabled={!canSend && onBlockedSend ? true : undefined}
          className={cx(
            'grid h-9 w-9 shrink-0 animate-pop place-items-center rounded-xl bg-primary-500 text-fg shadow-lg shadow-primary-500/20 transition-colors hover:bg-primary-400 disabled:opacity-50 aria-disabled:opacity-50 aria-disabled:hover:bg-primary-500',
            !hasText && 'sr-only',
          )}
          // Con onBlockedSend sigue tocable: el submit avisa en vez de enviar.
          disabled={!canSend && !onBlockedSend}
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
      {pickerTab !== null &&
        pickerPosition &&
        createPortal(
          <div className="fixed z-50" ref={pickerRef} style={pickerPosition}>
            <Suspense fallback={null}>
              <ComposerPicker
                custom={customEmojis}
                onClose={() => closePicker(true)}
                onInsertEmoji={(emoji) => {
                  closePicker();
                  onInsertEmoji(emoji);
                }}
                onSendGif={
                  sendGif &&
                  ((gif) => {
                    closePicker();
                    sendGif(gif);
                  })
                }
                onTabChange={changePickerTab}
                recentEmojis={recent}
                tab={pickerTab}
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </div>
  );
}
