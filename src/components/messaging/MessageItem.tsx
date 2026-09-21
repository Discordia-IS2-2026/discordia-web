import { useState } from 'react';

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
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const isOwn = Boolean(currentUserId && message.authorId === currentUserId);
  const detailEntries = Object.entries(reactionDetail).filter(([, users]) => users.length > 0);
  const hasUnloadedReactions = message.reactionsCount > 0 && detailEntries.length === 0;

  const handleToggleReaction = (emoji: string) => {
    setIsPickerOpen(false);
    void onToggleReaction(message.messageId, emoji).catch((error: unknown) => {
      setActionError(error instanceof Error ? error.message : 'No se pudo reaccionar.');
    });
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
          {!message.deleted && (
            <span className="message-reactions-wrap">
              <button
                aria-label="Agregar reacción"
                className="reaction-add"
                onClick={() => setIsPickerOpen((open) => !open)}
                type="button"
              >
                ☺+
              </button>
              {isPickerOpen && (
                <span className="reaction-picker" role="menu">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      aria-label={`Reaccionar con ${emoji}`}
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
          )}
        </div>

        {message.deleted ? (
          <p className="message-content deleted">Este mensaje fue eliminado.</p>
        ) : isEditing ? (
          <div className="message-edit-form">
            <textarea
              aria-label="Editar mensaje"
              maxLength={2000}
              onChange={(event) => setDraft(event.target.value)}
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

        {!message.deleted && (detailEntries.length > 0 || hasUnloadedReactions) && (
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
                onClick={() => void onLoadReactions(message.messageId).catch(() => {})}
                type="button"
              >
                Ver reacciones ({message.reactionsCount})
              </button>
            )}
          </div>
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
