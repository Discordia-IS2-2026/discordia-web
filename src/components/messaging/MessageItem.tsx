import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { mentionLabel, mentionsUser, roleMentionLabel, splitMessageContent } from '@discordia/core';
import type { Message, PublicUser } from '@discordia/core';

import { quickSuggestions, rememberReaction, useRecentReactions } from './recentEmojis';

// El selector de emojis (y su catálogo completo) se carga sólo al abrirlo.
const EmojiPicker = lazy(() =>
  import('./EmojiPicker').then((module) => ({ default: module.EmojiPicker })),
);

const ACTIONS_MENU_WIDTH = 150;
const ACTIONS_MENU_HEIGHT = 104;
const ACTION_MENU_GAP = 6;
const EMOJI_PICKER_WIDTH = 340;
const EMOJI_PICKER_HEIGHT = 420;
const EMOJI_PICKER_GAP = 8;

/** Icono gris (carita con un "+") para indicar que se puede reaccionar. */
const AddReactionIcon = () => (
  <svg
    aria-hidden="true"
    fill="none"
    focusable="false"
    height={18}
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.8}
    viewBox="0 0 24 24"
    width={18}
  >
    <path d="M20.5 13.5A9 9 0 1 1 11.5 3.2" />
    <path d="M8.5 14.5s1.4 1.7 3.5 1.7c.6 0 1.1-.1 1.6-.3" />
    <path d="M9 9.5h.01M15 9.5h.01" />
    <path d="M18.5 3v5M16 5.5h5" />
  </svg>
);

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const authorLabel = (
  authorId: string,
  currentUserId: string | null,
  author: PublicUser | undefined,
): string => {
  if (currentUserId && authorId === currentUserId) return 'Tú';
  // Mientras no llega el perfil (o si el usuario no existe) se muestra el id corto.
  return author?.name ?? authorId.slice(0, 8);
};

interface MessageItemProps {
  message: Message;
  currentUserId: string | null;
  /** Perfil publico del autor; si todavia no se resolvio se usa el id. */
  author?: PublicUser;
  /** Perfiles de los usuarios mencionados en el contenido (id -> perfil). */
  mentionedUsers?: Record<string, PublicUser>;
  /** Nombres de los roles mencionados (`<@&roleId>`) por id (CA2). */
  roleNames?: Record<string, string>;
  reactionDetail: Record<string, string[]>;
  onEdit: (messageId: string, content: string) => Promise<void>;
  onRemove: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onLoadReactions: (messageId: string) => Promise<void>;
  /** Solo en canales de servidor: reportar el mensaje de otro miembro a los moderadores. */
  onReport?: (message: Message) => void;
}

export function MessageItem({
  message,
  currentUserId,
  author,
  mentionedUsers = {},
  roleNames = {},
  reactionDetail,
  onEdit,
  onRemove,
  onToggleReaction,
  onLoadReactions,
  onReport,
}: MessageItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reactionsError, setReactionsError] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [actionsMenuPos, setActionsMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [pickerMenuPos, setPickerMenuPos] = useState<{ top: number; left: number } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerMenuRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLSpanElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const loadedReactionsRef = useRef(new Set<string>());
  const recentReactions = useRecentReactions();

  const isOwn = Boolean(currentUserId && message.authorId === currentUserId);
  const canReport = Boolean(onReport && currentUserId && !isOwn);
  const mentionsCurrentUser =
    !message.deleted &&
    mentionsUser(message.content, message.mentions, message.authorId, currentUserId);
  const detailEntries = Object.entries(reactionDetail).filter(([, users]) => users.length > 0);
  const hasUnloadedReactions = message.reactionsCount > 0 && detailEntries.length === 0;

  useEffect(() => {
    if (isEditing) editRef.current?.focus();
  }, [isEditing]);

  const handleLoadReactions = async () => {
    setReactionsError(null);
    try {
      await onLoadReactions(message.messageId);
    } catch (error) {
      setReactionsError(
        error instanceof Error ? error.message : 'No se pudieron cargar las reacciones.',
      );
    }
  };

  // Carga las reacciones automáticamente, sin requerir el botón "Ver reacciones".
  useEffect(() => {
    if (!hasUnloadedReactions || loadedReactionsRef.current.has(message.messageId)) return;
    loadedReactionsRef.current.add(message.messageId);
    void handleLoadReactions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnloadedReactions, message.messageId]);

  const isMenuOpen = isPickerOpen || isActionsOpen;

  useEffect(() => {
    if (!isMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const insidePicker = Boolean(pickerRef.current && pickerRef.current.contains(target));
      const insidePickerMenu = Boolean(
        pickerMenuRef.current && pickerMenuRef.current.contains(target),
      );
      const insideActions = Boolean(actionsRef.current && actionsRef.current.contains(target));
      const insideActionsMenu = Boolean(
        actionsMenuRef.current && actionsMenuRef.current.contains(target),
      );
      if (!insidePicker && !insidePickerMenu && !insideActions && !insideActionsMenu) {
        setIsPickerOpen(false);
        setIsActionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsPickerOpen(false);
        setIsActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  const updateActionsMenuPosition = useCallback(() => {
    const anchor = actionsRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    let top = rect.bottom + ACTION_MENU_GAP;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < ACTIONS_MENU_HEIGHT + ACTION_MENU_GAP && rect.top > spaceBelow) {
      top = Math.max(8, rect.top - ACTIONS_MENU_HEIGHT - ACTION_MENU_GAP);
    }
    const left = Math.max(
      8,
      Math.min(rect.right - ACTIONS_MENU_WIDTH, window.innerWidth - ACTIONS_MENU_WIDTH - 8),
    );
    setActionsMenuPos({ top, left });
  }, []);

  useEffect(() => {
    if (!isActionsOpen) {
      setActionsMenuPos(null);
      return;
    }
    updateActionsMenuPosition();
    const reposition = () => updateActionsMenuPosition();
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [isActionsOpen, updateActionsMenuPosition]);

  const updatePickerMenuPosition = useCallback(() => {
    const anchor = pickerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < EMOJI_PICKER_HEIGHT + EMOJI_PICKER_GAP && rect.top > spaceBelow;
    const top = openUp
      ? Math.max(8, rect.top - EMOJI_PICKER_HEIGHT - EMOJI_PICKER_GAP)
      : rect.bottom + EMOJI_PICKER_GAP;
    // Alinear a la derecha del botón si el selector se saldría por la derecha.
    let left = rect.left;
    if (left + EMOJI_PICKER_WIDTH > window.innerWidth - 8) {
      left = rect.right - EMOJI_PICKER_WIDTH;
    }
    left = Math.max(8, Math.min(left, window.innerWidth - EMOJI_PICKER_WIDTH - 8));
    setPickerMenuPos({ top, left });
  }, []);

  useEffect(() => {
    if (!isPickerOpen) {
      setPickerMenuPos(null);
      return;
    }
    updatePickerMenuPosition();
    const reposition = () => updatePickerMenuPosition();
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [isPickerOpen, updatePickerMenuPosition]);

  const handleToggleReaction = (emoji: string) => {
    setIsPickerOpen(false);
    void onToggleReaction(message.messageId, emoji).then(
      () => rememberReaction(emoji),
      (error: unknown) => {
        setActionError(error instanceof Error ? error.message : 'No se pudo reaccionar.');
      },
    );
  };

  const handleEditKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      setIsEditing(false);
      setDraft(message.content);
    }
  };

  const handleSave = async () => {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || trimmed.length > 2000 || trimmed === message.content) {
      setIsEditing(false);
      setDraft(message.content);
      return;
    }
    try {
      await onEdit(message.messageId, trimmed);
      setIsEditing(false);
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo editar.');
    }
  };

  const handleRemove = async () => {
    if (!window.confirm('¿Eliminar este mensaje?')) return;
    try {
      await onRemove(message.messageId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo eliminar.');
    }
  };

  return (
    <article className={`message-row${mentionsCurrentUser ? ' mentioned' : ''}`}>
      <div className="message-avatar" aria-hidden="true">
        {author?.avatar_url && !avatarLoadFailed ? (
          <img alt="" onError={() => setAvatarLoadFailed(true)} src={author.avatar_url} />
        ) : (
          (author?.name ?? message.authorId).slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="message-body">
        <div className="message-meta">
          <span className="message-author">
            {authorLabel(message.authorId, currentUserId, author)}
          </span>
          <span className="message-time">{formatTime(message.createdAt)}</span>
          {message.edited && !message.deleted && <span className="message-edited">(editado)</span>}
        </div>

        {message.deleted ? (
          <p className="message-content deleted">Este mensaje fue eliminado.</p>
        ) : isEditing ? (
          <div className="message-edit-form">
            <textarea
              aria-label="Editar mensaje"
              maxLength={2000}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleEditKeyDown}
              ref={editRef}
              rows={2}
              value={draft}
            />
            <div className="message-edit-actions">
              <button
                className="secondary-button"
                onClick={() => setIsEditing(false)}
                type="button"
              >
                Cancelar
              </button>
              <button className="primary-button" onClick={() => void handleSave()} type="button">
                Guardar
              </button>
            </div>
          </div>
        ) : (
          <p className={`message-content${mentionsCurrentUser ? ' mentioned' : ''}`}>
            {splitMessageContent(
              message.content,
              message.mentions,
              message.authorId,
              message.mentionedRoles,
              message.mentionsEveryone,
            ).map((segment, index) => {
              if (segment.type === 'mention') {
                return (
                  <span
                    className={`mention${segment.userId === currentUserId ? ' mention-own' : ''}`}
                    key={`mention-${index}`}
                  >
                    @{mentionLabel(segment.userId, mentionedUsers)}
                  </span>
                );
              }
              if (segment.type === 'role') {
                return (
                  <span className="mention mention-role" key={`role-${index}`}>
                    @{roleMentionLabel(segment.roleId, roleNames)}
                  </span>
                );
              }
              if (segment.type === 'everyone') {
                return (
                  <span className="mention mention-everyone" key={`everyone-${index}`}>
                    @everyone
                  </span>
                );
              }
              return <span key={`text-${index}`}>{segment.value}</span>;
            })}
          </p>
        )}

        {detailEntries.length > 0 && (
          <div className="message-reactions">
            {detailEntries.map(([emoji, users]) => {
              const mine = Boolean(currentUserId && users.includes(currentUserId));
              return (
                <button
                  className={`reaction-chip${mine ? ' mine' : ''}`}
                  key={emoji}
                  onClick={() => handleToggleReaction(emoji)}
                  title={mine ? 'Quitar mi reacción' : 'Reaccionar'}
                  type="button"
                >
                  <span aria-hidden="true">{emoji}</span>
                  {users.length}
                </button>
              );
            })}
          </div>
        )}

        {!message.deleted && (
          <div
            className={`message-hover-reactions${isPickerOpen || isActionsOpen ? ' open' : ''}`}
            ref={pickerRef}
          >
            {(isOwn || canReport) && (
              <span className="message-actions-wrap" ref={actionsRef}>
                <button
                  aria-expanded={isActionsOpen}
                  aria-haspopup="menu"
                  aria-label="Acciones del mensaje"
                  className="message-actions-toggle"
                  onClick={() => setIsActionsOpen((open) => !open)}
                  type="button"
                >
                  ⋯
                </button>
                {isActionsOpen &&
                  actionsMenuPos &&
                  createPortal(
                    <div
                      className="message-actions-menu"
                      ref={actionsMenuRef}
                      role="menu"
                      style={{ left: actionsMenuPos.left, top: actionsMenuPos.top }}
                    >
                      {isOwn && (
                        <>
                          <button
                            onClick={() => {
                              setDraft(message.content);
                              setIsEditing(true);
                              setIsActionsOpen(false);
                            }}
                            role="menuitem"
                            type="button"
                          >
                            Editar
                          </button>
                          <button
                            className="danger"
                            onClick={() => {
                              setIsActionsOpen(false);
                              void handleRemove();
                            }}
                            role="menuitem"
                            type="button"
                          >
                            Eliminar
                          </button>
                        </>
                      )}
                      {canReport && (
                        <button
                          className="danger"
                          onClick={() => {
                            setIsActionsOpen(false);
                            onReport?.(message);
                          }}
                          role="menuitem"
                          type="button"
                        >
                          Reportar mensaje
                        </button>
                      )}
                    </div>,
                    document.body,
                  )}
              </span>
            )}
            <span className="reaction-quick" aria-label="Reacciones rápidas">
              {quickSuggestions(recentReactions).map((emoji) => (
                <button
                  aria-label={`Reaccionar con ${emoji}`}
                  className="reaction-quick-button"
                  key={emoji}
                  onClick={() => handleToggleReaction(emoji)}
                  title={`Reaccionar con ${emoji}`}
                  type="button"
                >
                  <span aria-hidden="true">{emoji}</span>
                </button>
              ))}
            </span>
            <button
              aria-expanded={isPickerOpen}
              aria-haspopup="dialog"
              aria-label="Agregar reacción"
              className={`reaction-add${isPickerOpen ? ' open' : ''}`}
              onClick={() => setIsPickerOpen((open) => !open)}
              title="Agregar reacción"
              type="button"
            >
              <AddReactionIcon />
            </button>
            {isPickerOpen &&
              pickerMenuPos &&
              createPortal(
                <div
                  className="reaction-picker-portal"
                  ref={pickerMenuRef}
                  style={{ left: pickerMenuPos.left, top: pickerMenuPos.top }}
                >
                  <Suspense fallback={null}>
                    <EmojiPicker
                      onClose={() => setIsPickerOpen(false)}
                      onSelect={handleToggleReaction}
                      recentEmojis={recentReactions}
                    />
                  </Suspense>
                </div>,
                document.body,
              )}
          </div>
        )}

        {reactionsError && (
          <p className="message-error">
            {reactionsError}
            <button
              className="message-action-button"
              onClick={() => void handleLoadReactions()}
              type="button"
            >
              Reintentar
            </button>
          </p>
        )}

        {actionError && <p className="message-error">{actionError}</p>}
      </div>
    </article>
  );
}
