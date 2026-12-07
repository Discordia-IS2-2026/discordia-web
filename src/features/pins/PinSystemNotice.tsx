import { useState } from 'react';

import type { Message, PublicUser } from '@discordia/core';

import { Icon } from '../../ui/Icon';
import { formatTime } from '../chat/messageFormat';

interface PinSystemNoticeProps {
  message: Message;
  actor?: PublicUser;
  currentUserId: string | null;
  /** "este canal" o "este chat". */
  scope: string;
  /** Ir al mensaje fijado. */
  onJump?: (messageId: string) => void;
  /** Abrir la lista de fijados. */
  onOpenPins?: () => void;
  /** Quien fijó puede borrar el aviso, como cualquier mensaje propio. */
  onRemove?: (messageId: string) => Promise<void>;
}

/** Aviso del sistema "X fijó un mensaje en este canal", con el formato de Discord. */
export function PinSystemNotice({
  message,
  actor,
  currentUserId,
  scope,
  onJump,
  onOpenPins,
  onRemove,
}: PinSystemNoticeProps) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOwn = Boolean(currentUserId && message.authorId === currentUserId);
  const actorName = isOwn ? 'Tú' : (actor?.name ?? 'Alguien');
  const pinnedMessageId = message.system?.pinnedMessageId;

  const remove = async () => {
    if (!onRemove) return;
    setRemoving(true);
    setError(null);
    try {
      await onRemove(message.messageId);
    } catch {
      setError('No se pudo eliminar el aviso.');
      setRemoving(false);
    }
  };

  return (
    <div
      className="group -mx-3 flex items-start gap-3 rounded-xl px-3 py-1.5 text-sm text-fg-subtle hover:bg-white/[0.02]"
      data-message-id={message.messageId}
      data-system-event="message-pinned"
      role="status"
    >
      <span className="grid w-10 shrink-0 place-items-center pt-0.5 text-fg-faint">
        <Icon name="pin" size={16} />
      </span>
      <p className="min-w-0 flex-1 leading-6">
        <span className="font-semibold text-fg">{actorName}</span> {isOwn ? 'fijaste' : 'fijó'}{' '}
        {onJump && pinnedMessageId ? (
          <button
            className="font-semibold text-fg hover:underline"
            onClick={() => onJump(pinnedMessageId)}
            type="button"
          >
            un mensaje
          </button>
        ) : (
          'un mensaje'
        )}{' '}
        en {scope}.
        {onOpenPins && (
          <>
            {' '}
            <button
              className="font-semibold text-primary-300 hover:underline"
              onClick={onOpenPins}
              type="button"
            >
              Ver todos los fijados
            </button>
            .
          </>
        )}{' '}
        <span className="text-xs text-fg-faint">{formatTime(message.createdAt)}</span>
        {error && <span className="ml-2 text-xs text-danger-300">{error}</span>}
      </p>
      {isOwn && onRemove && (
        <button
          aria-label="Eliminar aviso"
          className="hidden h-7 w-7 shrink-0 place-items-center rounded-lg text-fg-faint hover:bg-white/5 hover:text-danger-300 focus-visible:grid group-hover:grid group-focus-within:grid"
          disabled={removing}
          onClick={() => void remove()}
          title="Eliminar aviso"
          type="button"
        >
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}
