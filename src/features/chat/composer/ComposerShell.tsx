import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { ATTACHMENT_ACCEPT, formatFileSize, isVideoAttachment } from '@discordia/core';
import type { AttachmentFile, Gif } from '@discordia/core';

import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import { useRecentReactions } from '../../../components/messaging/recentEmojis';
import { useCustomEmojiPicker } from '../../premium/customEmojis';
import { usePremium } from '../../premium/PremiumContext';
import { useAnchoredPosition } from '../useAnchoredPosition';

const EmojiPicker = lazy(() =>
  import('../../../components/messaging/EmojiPicker').then((module) => ({
    default: module.EmojiPicker,
  })),
);
const ServerEmojiPanel = lazy(() =>
  import('../../../components/messaging/ServerEmojiPanel').then((module) => ({
    default: module.ServerEmojiPanel,
  })),
);
const GifPicker = lazy(() =>
  import('../../../components/messaging/GifPicker').then((module) => ({
    default: module.GifPicker,
  })),
);
const PICKER_SIZE = { width: 340, height: 420 };
const GIF_PICKER_SIZE = { width: 340, height: 440 };
const SERVER_EMOJI_SIZE = { width: 440, height: 540 };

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
  /**
   * Aislado temporalmente: el candado va en el amarillo de aviso y tocar la barra,
   * Regalo, GIF o Emoji llama a esta función (muestra por qué no puede escribir) en vez de
   * no hacer nada. Los botones quedan deshabilitados (aria-disabled).
   */
  onBlockedAttempt?: () => void;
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
  /** Archivos elegidos para el próximo envío (se muestran arriba del campo). */
  attachments?: AttachmentFile[];
  /** Archivos elegidos, pegados o soltados: el composer los valida (useComposerAttachments). */
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  /** Elegir un GIF lo manda en el acto (sin el texto escrito). Sin esto no hay botón GIF. */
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
  onInsertEmoji,
  overlay,
  banner,
  footer,
  typing,
  fullWidth = false,
  onCreatePoll,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
  onSendGif,
}: ComposerShellProps) {
  const { openPremium } = usePremium();
  const customEmojis = useCustomEmojiPicker();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recent = useRecentReactions();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerPosition = useAnchoredPosition(emojiRef, isPickerOpen, PICKER_SIZE);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const [isGifPickerOpen, setIsGifPickerOpen] = useState(false);
  const gifRef = useRef<HTMLButtonElement>(null);
  const gifPickerRef = useRef<HTMLDivElement>(null);
  const gifPickerPosition = useAnchoredPosition(gifRef, isGifPickerOpen, GIF_PICKER_SIZE);
  // Emojis del servidor (cargar/eliminar con permiso): solo en canales de un servidor.
  const [isServerEmojiOpen, setIsServerEmojiOpen] = useState(false);
  const serverEmojiRef = useRef<HTMLButtonElement>(null);
  const serverEmojiPanelRef = useRef<HTMLDivElement>(null);
  const serverEmojiPosition = useAnchoredPosition(
    serverEmojiRef,
    isServerEmojiOpen,
    SERVER_EMOJI_SIZE,
  );

  useEffect(() => {
    if (!isServerEmojiOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !serverEmojiPanelRef.current?.contains(target) &&
        !serverEmojiRef.current?.contains(target)
      )
        setIsServerEmojiOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isServerEmojiOpen]);

  useEffect(() => {
    if (!isGifPickerOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!gifPickerRef.current?.contains(target) && !gifRef.current?.contains(target))
        setIsGifPickerOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isGifPickerOpen]);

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
          onSubmit();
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
        {!hasText && (
          <IconButton
            aria-disabled={onBlockedAttempt ? true : undefined}
            className={cx('p-2', onBlockedAttempt && 'opacity-50')}
            // Aislado: sin `disabled` para que el toque llegue y explique por qué.
            disabled={disabled && !onBlockedAttempt}
            icon="gift"
            label="Regalo"
            onClick={onBlockedAttempt ?? openPremium}
          />
        )}
        {onSendGif && (
          <button
            aria-disabled={onBlockedAttempt ? true : undefined}
            aria-expanded={isGifPickerOpen}
            aria-haspopup="dialog"
            aria-label="Elegir un GIF"
            className={cx(
              'my-1.5 shrink-0 rounded-md border-2 border-current px-1 text-[11px] leading-4 font-extrabold tracking-wide text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50',
              onBlockedAttempt && 'opacity-50',
            )}
            // Aislado: sin `disabled` para que el toque llegue y explique por qué.
            disabled={(disabled || locked) && !onBlockedAttempt}
            onClick={
              onBlockedAttempt ??
              (() => {
                setIsPickerOpen(false);
                setIsServerEmojiOpen(false);
                setIsGifPickerOpen((open) => !open);
              })
            }
            ref={gifRef}
            type="button"
          >
            GIF
          </button>
        )}
        {customEmojis.currentServerId && (
          <button
            aria-disabled={onBlockedAttempt ? true : undefined}
            aria-expanded={isServerEmojiOpen}
            aria-haspopup="dialog"
            aria-label="Emojis del servidor"
            className={cx(
              'p-2 text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50',
              onBlockedAttempt && 'opacity-50',
            )}
            disabled={disabled && !onBlockedAttempt}
            onClick={
              onBlockedAttempt ??
              (() => {
                setIsPickerOpen(false);
                setIsGifPickerOpen(false);
                setIsServerEmojiOpen((open) => !open);
              })
            }
            ref={serverEmojiRef}
            title="Emojis del servidor"
            type="button"
          >
            <Icon name="sparkles" />
          </button>
        )}
        <button
          aria-disabled={onBlockedAttempt ? true : undefined}
          aria-expanded={isPickerOpen}
          aria-haspopup="dialog"
          aria-label="Insertar emoji"
          className={cx(
            'p-2 text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50',
            onBlockedAttempt && 'opacity-50',
          )}
          disabled={disabled && !onBlockedAttempt}
          onClick={
            onBlockedAttempt ??
            (() => {
              setIsGifPickerOpen(false);
              setIsServerEmojiOpen(false);
              setIsPickerOpen((open) => !open);
            })
          }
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
      {isServerEmojiOpen &&
        serverEmojiPosition &&
        createPortal(
          <div className="fixed z-50" ref={serverEmojiPanelRef} style={serverEmojiPosition}>
            <Suspense fallback={null}>
              <ServerEmojiPanel
                custom={customEmojis}
                onClose={() => {
                  setIsServerEmojiOpen(false);
                  serverEmojiRef.current?.focus();
                }}
                onSelect={(token) => {
                  setIsServerEmojiOpen(false);
                  onInsertEmoji(token);
                }}
              />
            </Suspense>
          </div>,
          document.body,
        )}
      {isGifPickerOpen &&
        onSendGif &&
        gifPickerPosition &&
        createPortal(
          <div className="fixed z-50" ref={gifPickerRef} style={gifPickerPosition}>
            <Suspense fallback={null}>
              <GifPicker
                onClose={() => {
                  setIsGifPickerOpen(false);
                  gifRef.current?.focus();
                }}
                onSelect={(gif) => {
                  setIsGifPickerOpen(false);
                  onSendGif(gif);
                }}
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </div>
  );
}
