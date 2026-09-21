import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

import type { Message } from '../../types/message';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮', '😢', '🔥', '✅'];

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const authorLabel = (authorId: string, currentUserId: string | null): string => {
  if (currentUserId && authorId === currentUserId) return 'Tú';
  return authorId.slice(0, 8);
};

interface MessageItemProps {
  message: Message;
  currentUserId: string | null;
  reactionDetail: Record<string, string[]>;
  onEdit: (messageId: string, content: string) => Promise<void>;
  onRemove: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onLoadReactions: (messageId: string) => Promise<void>;
}

export function MessageItem({
  message,
  currentUserId,
  reactionDetail,
  onEdit,
  onRemove,
  onToggleReaction,
  onLoadReactions,
}: MessageItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reactionsError, setReactionsError] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLSpanElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);

  const isOwn = Boolean(currentUserId && message.authorId === currentUserId);
  const detailEntries = Object.entries(reactionDetail).filter(([, users]) => users.length > 0);
  const hasUnloadedReactions = message.reactionsCount > 0 && detailEntries.length === 0;

  useEffect(() => {
    if (isEditing) editRef.current?.focus();
  }, [isEditing]);

  useEffect(() => {
    if (!isPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsPickerOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPickerOpen]);

  const handleToggleReaction = (emoji: string) => {
    setIsPickerOpen(false);
    void onToggleReaction(message.messageId, emoji).catch((error: unknown) => {
      setActionError(error instanceof Error ? error.message : 'No se pudo reaccionar.');
    });
  };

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
    <article className="message-row">
      <div className="message-avatar" aria-hidden="true">
        {message.authorId.slice(0, 1).toUpperCase()}
      </div>
      <div className="message-body">
        <div className="message-meta">
          <span className="message-author">{authorLabel(message.authorId, currentUserId)}</span>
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
          <p className="message-content">{message.content}</p>
        )}

        {!message.deleted && (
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
            {hasUnloadedReactions && (
              <button
                className="reaction-load"
                onClick={() => void handleLoadReactions()}
                type="button"
              >
                Ver reacciones ({message.reactionsCount})
              </button>
            )}
            <span className="reaction-add-wrap" ref={pickerRef}>
              <button
                aria-label="Agregar reacción"
                className="reaction-add"
                onClick={() => setIsPickerOpen((open) => !open)}
                type="button"
              >
                <span aria-hidden="true">🙂</span>
                <span className="reaction-add-plus" aria-hidden="true">
                  +
                </span>
              </button>
              {isPickerOpen && (
                <span className="reaction-picker" role="menu">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      aria-label={`Reaccionar con ${emoji}`}
                      autoFocus={emoji === QUICK_EMOJIS[0]}
                      key={emoji}
                      onClick={() => handleToggleReaction(emoji)}
                      type="button"
                    >
                      {emoji}
                    </button>
                  ))}
                </span>
              )}
            </span>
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

        {isOwn && !message.deleted && !isEditing && (
          <div className="message-actions">
            <button
              className="message-action-button"
              onClick={() => {
                setDraft(message.content);
                setIsEditing(true);
              }}
              type="button"
            >
              Editar
            </button>
            <button
              className="message-action-button danger"
              onClick={() => void handleRemove()}
              type="button"
            >
              Eliminar
            </button>
          </div>
        )}

        {actionError && <p className="message-error">{actionError}</p>}
      </div>
    </article>
  );
}
