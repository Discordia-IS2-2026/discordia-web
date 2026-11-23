import { attachmentsLabel, replyExcerpt } from '@discordia/core';
import type { Message, MessageReply, PublicUser } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';

interface ReplyPreviewProps {
  reply: MessageReply;
  /**
   * El original si está cargado en la lista: tiene prioridad sobre la cita del
   * backend, así una edición o un borrado en vivo se ven al instante.
   */
  original?: Message;
  /** Perfiles conocidos (autor del original y sus menciones). */
  profiles: Record<string, PublicUser>;
  roleNames?: Record<string, string>;
  currentUserId: string | null;
  /** Ir al original; sin esto la cita no es clickeable. */
  onJump?: (messageId: string) => void;
}

/** Cita de una respuesta, arriba del mensaje: línea curva, autor y extracto del original. */
export function ReplyPreview({
  reply,
  original,
  profiles,
  roleNames = {},
  currentUserId,
  onJump,
}: ReplyPreviewProps) {
  const deleted = original ? original.deleted : reply.deleted;
  const authorId = original?.authorId ?? reply.authorId;
  const content = original ? original.content : reply.content;
  const author = authorId ? profiles[authorId] : undefined;
  const authorName =
    authorId && currentUserId && authorId.toLowerCase() === currentUserId.toLowerCase()
      ? 'Tú'
      : (author?.name ?? authorId?.slice(0, 8) ?? '');
  const excerpt = deleted ? '' : replyExcerpt(content, profiles, roleNames);
  const attachmentOnly = !deleted && excerpt.trim().length === 0;
  const text = deleted
    ? 'Mensaje original eliminado'
    : attachmentOnly
      ? attachmentsLabel(original?.attachments)
      : excerpt;

  const inner = (
    <>
      {!deleted && authorId && (
        <>
          <Avatar
            id={authorId}
            name={author?.name ?? authorId}
            size="xs"
            src={author?.avatar_url}
          />
          <span className="shrink-0 font-semibold text-fg-secondary">@{authorName}</span>
        </>
      )}
      <span className={cx('min-w-0 truncate', (deleted || attachmentOnly) && 'italic')}>
        {text}
      </span>
    </>
  );

  return (
    <div
      // Alto fijo (h-5): el avatar de la respuesta baja lo mismo (mt-5) y la curva
      // va del centro de ese avatar (x = -32px: avatar de 40px + gap de 12px)
      // hasta la cita.
      className="relative flex h-5 min-w-0 items-center gap-1.5 pl-1 text-xs text-fg-muted"
      data-reply-preview=""
    >
      {/* Línea curva que une la cita con el avatar de la respuesta, como en Discord. */}
      <span
        aria-hidden="true"
        className="absolute top-1/2 -left-[33px] h-[10px] w-[35px] rounded-tl-md border-t-2 border-l-2 border-white/15"
      />
      {onJump && !deleted ? (
        <button
          aria-label={`Ir al mensaje de ${authorName} al que responde`}
          className="flex min-w-0 items-center gap-1.5 text-left hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          onClick={() => onJump(reply.messageId)}
          type="button"
        >
          {inner}
        </button>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5">{inner}</span>
      )}
    </div>
  );
}
