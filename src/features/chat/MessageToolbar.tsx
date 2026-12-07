import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseCustomEmojiToken, reactionEmojiAccess } from '@discordia/core';
import { CustomEmojiImage } from '../../components/messaging/CustomEmojiImage';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { quickSuggestions, useRecentReactions } from '../../components/messaging/recentEmojis';
import type { CustomEmojiPickerOptions } from '../premium/customEmojis';
import { useAnchoredPosition } from './useAnchoredPosition';

// El selector de emojis (y su catálogo completo) se carga sólo al abrirlo.
const EmojiPicker = lazy(() =>
  import('../../components/messaging/EmojiPicker').then((module) => ({
    default: module.EmojiPicker,
  })),
);

const MENU_SIZE = { width: 168, height: 188 };
const PICKER_SIZE = { width: 340, height: 420 };

const toolButton =
  'grid h-8 min-w-8 place-items-center px-1.5 text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:opacity-50';

interface MessageToolbarProps {
  customEmojis: CustomEmojiPickerOptions;
  canEdit: boolean;
  /** Eliminar el propio mensaje; por defecto, lo mismo que canEdit. */
  canDelete?: boolean;
  /** Reacciones rápidas y selector de emojis (false: aislado temporalmente). */
  canReact?: boolean;
  canReport: boolean;
  onReact: (emoji: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
  /** Responder el mensaje (solo canales, con permiso de enviar). Sin esto no hay botón. */
  onReply?: () => void;
  /**
   * Crear un hilo a partir de este mensaje, sea de quien sea (solo canales de
   * texto con permiso de enviar). Sin esto no hay botón.
   */
  onCreateThread?: () => void;
  /** Fijar o desfijar el mensaje (requiere PIN_MESSAGES). Sin esto no hay opción. */
  onTogglePin?: () => void;
  /** El mensaje está fijado: la opción dice "Desfijar mensaje". */
  pinned?: boolean;
  /** Reenviar el mensaje a otro canal o chat privado. Sin esto no hay opción. */
  onForward?: () => void;
  /** Solo quien inició el hilo: destacar (o dejar de destacar) el mensaje como respuesta. */
  onToggleAcceptedAnswer?: () => void;
  /** Es la respuesta destacada del hilo: la opción dice "Quitar como respuesta". */
  acceptedAnswer?: boolean;
}

/**
 * Acciones que aparecen al pasar el mouse (o con foco) sobre un mensaje:
 * reacciones rápidas, selector de emojis, responder y el menú con editar, eliminar y reportar.
 */
export function MessageToolbar({
  customEmojis,
  canEdit,
  canDelete = canEdit,
  canReact = true,
  canReport,
  onReact,
  onEdit,
  onDelete,
  onReport,
  onReply,
  onCreateThread,
  onTogglePin,
  pinned = false,
  onForward,
  onToggleAcceptedAnswer,
  acceptedAnswer = false,
}: MessageToolbarProps) {
  const recent = useRecentReactions();
  const access = (emoji: string) =>
    reactionEmojiAccess(
      emoji,
      customEmojis.emojis,
      customEmojis.currentServerId,
      customEmojis.isPremium,
    );
  const suggestions = quickSuggestions(recent.filter((emoji) => access(emoji) !== 'unavailable'));
  const resolved = Object.fromEntries(
    customEmojis.emojis.map((emoji) => [emoji.id, { ...emoji, available: true }]),
  );
  const [open, setOpen] = useState<'menu' | 'picker' | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pickerButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const menuPosition = useAnchoredPosition(menuButtonRef, open === 'menu', MENU_SIZE);
  const pickerPosition = useAnchoredPosition(pickerButtonRef, open === 'picker', PICKER_SIZE);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!toolbarRef.current?.contains(target) && !popoverRef.current?.contains(target))
        setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const react = (emoji: string) => {
    if (access(emoji) !== 'allowed') return;
    setOpen(null);
    onReact(emoji);
  };
  const menuItem = (label: string, action: () => void, danger = false) => (
    <button
      className={cx(
        'w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none',
        danger ? 'text-danger-400' : 'text-fg-secondary',
      )}
      onClick={() => {
        setOpen(null);
        action();
      }}
      role="menuitem"
      type="button"
    >
      {label}
    </button>
  );

  return (
    <div
      className={cx(
        'absolute -top-4 right-3 z-10 overflow-hidden rounded-lg border border-white/10 bg-surface-raised shadow-xl',
        open ? 'flex' : 'hidden group-focus-within:flex group-hover:flex',
      )}
      data-message-toolbar=""
      ref={toolbarRef}
    >
      {canReact && (
        <span aria-label="Reacciones rápidas" className="flex" role="group">
          {suggestions.map((emoji) => {
            const custom = parseCustomEmojiToken(emoji);
            const locked = access(emoji) === 'premium';
            const name = custom ? (resolved[custom.id]?.name ?? custom.name) : emoji;
            return (
              <button
                aria-label={`Reaccionar con ${custom ? `:${name}:` : name}${locked ? ', requiere Premium' : ''}`}
                disabled={locked}
                className={toolButton}
                key={emoji}
                onClick={() => react(emoji)}
                title={locked ? `${name} · Requiere Premium` : name}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-base leading-none"
                >
                  {custom ? (
                    <span className="relative">
                      <CustomEmojiImage emoji={resolved[custom.id]} name={custom.name} reaction />
                      {locked && (
                        <span className="absolute -right-1 -bottom-1">
                          <Icon name="lock" size={10} />
                        </span>
                      )}
                    </span>
                  ) : (
                    emoji
                  )}
                </span>
              </button>
            );
          })}
        </span>
      )}
      {canReact && (
        <button
          aria-expanded={open === 'picker'}
          aria-haspopup="dialog"
          aria-label="Agregar reacción"
          className={toolButton}
          onClick={() => setOpen((current) => (current === 'picker' ? null : 'picker'))}
          ref={pickerButtonRef}
          title="Agregar reacción"
          type="button"
        >
          <Icon name="smile" size={18} />
        </button>
      )}
      {onReply && (
        <button
          aria-label="Responder"
          className={toolButton}
          onClick={() => {
            setOpen(null);
            onReply();
          }}
          title="Responder"
          type="button"
        >
          <Icon name="reply" size={18} />
        </button>
      )}
      {onForward && (
        <button
          aria-label="Reenviar"
          className={toolButton}
          onClick={() => {
            setOpen(null);
            onForward();
          }}
          title="Reenviar"
          type="button"
        >
          <Icon name="forward" size={18} />
        </button>
      )}
      {onCreateThread && (
        <button
          aria-label="Crear hilo"
          className={toolButton}
          onClick={() => {
            setOpen(null);
            onCreateThread();
          }}
          title="Crear hilo"
          type="button"
        >
          <Icon name="thread" size={18} />
        </button>
      )}
      {(canEdit ||
        canDelete ||
        canReport ||
        onCreateThread ||
        onTogglePin ||
        onForward ||
        onToggleAcceptedAnswer) && (
        <button
          aria-expanded={open === 'menu'}
          aria-haspopup="menu"
          aria-label="Acciones del mensaje"
          className={toolButton}
          onClick={() => setOpen((current) => (current === 'menu' ? null : 'menu'))}
          ref={menuButtonRef}
          type="button"
        >
          <Icon name="more" size={18} />
        </button>
      )}

      {open === 'menu' &&
        menuPosition &&
        createPortal(
          <div
            className="fixed z-50 w-[168px] animate-card-in rounded-xl border border-white/10 bg-surface-raised p-1 text-fg shadow-2xl"
            ref={popoverRef}
            role="menu"
            style={menuPosition}
          >
            {canEdit && menuItem('Editar', onEdit)}
            {onForward && menuItem('Reenviar', onForward)}
            {onCreateThread && menuItem('Crear hilo', onCreateThread)}
            {onTogglePin && menuItem(pinned ? 'Desfijar mensaje' : 'Fijar mensaje', onTogglePin)}
            {onToggleAcceptedAnswer &&
              menuItem(
                acceptedAnswer ? 'Quitar como respuesta' : 'Marcar como respuesta',
                onToggleAcceptedAnswer,
              )}
            {canDelete && menuItem('Eliminar', onDelete, true)}
            {canReport && menuItem('Reportar mensaje', onReport, true)}
          </div>,
          document.body,
        )}
      {open === 'picker' &&
        pickerPosition &&
        createPortal(
          <div className="fixed z-50" ref={popoverRef} style={pickerPosition}>
            <Suspense fallback={null}>
              <EmojiPicker
                custom={customEmojis}
                onClose={() => setOpen(null)}
                onSelect={react}
                recentEmojis={recent}
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </div>
  );
}
