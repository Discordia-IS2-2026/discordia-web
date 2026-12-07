import { useThreadUnread } from '@discordia/core';

import { MentionBadge } from '../../components/MentionBadge';

/** Contador rojo con las menciones; sin menciones pero con mensajes, un punto; si no, nada. */
export function ThreadUnreadIndicator({ threadId }: { threadId: string }) {
  const { unread, mentions } = useThreadUnread(threadId);
  if (!unread) return null;
  if (mentions > 0) return <MentionBadge className="shrink-0" count={mentions} />;
  return (
    <span
      aria-label="tiene mensajes sin leer"
      className="h-2 w-2 shrink-0 rounded-full bg-fg"
      data-thread-unread-dot=""
      role="img"
    />
  );
}
