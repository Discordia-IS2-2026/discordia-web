import type { PublicUser } from '@discordia/core';

import { Icon } from '../../ui/Icon';
import type { ChannelSystemEvent, MessageThreadLink } from '../chat/systemEvents';
import { formatTime } from '../chat/messageFormat';

interface ThreadSystemNoticeProps {
  event: ChannelSystemEvent;
  actor?: PublicUser;
}

/** Aviso del sistema de un hilo, con el mismo formato que Discord. */
export function ThreadSystemNotice({ event, actor }: ThreadSystemNoticeProps) {
  const actorName = actor?.name ?? 'Alguien';
  return (
    <div
      className="-mx-3 flex items-start gap-3 px-3 py-1.5 text-sm text-fg-subtle"
      data-system-event={event.kind}
      role="status"
    >
      <span className="grid w-10 shrink-0 place-items-center pt-0.5 text-fg-faint">
        <Icon name={event.kind === 'thread-created' ? 'thread' : 'pencil'} size={16} />
      </span>
      <p className="min-w-0 flex-1 leading-6">
        <span className="font-semibold text-fg">{actorName}</span>{' '}
        {event.kind === 'thread-created' ? (
          <>
            inició un hilo:{' '}
            <button
              className="font-semibold text-fg hover:underline"
              onClick={event.onOpenThread}
              type="button"
            >
              {event.threadName}
            </button>
            .
            {event.onOpenThreads && (
              <>
                {' '}
                <button
                  className="font-semibold text-primary-300 hover:underline"
                  onClick={event.onOpenThreads}
                  type="button"
                >
                  Ver todos los hilos
                </button>
                .
              </>
            )}
          </>
        ) : (
          <>
            cambió el nombre del hilo:{' '}
            <span className="font-semibold text-fg">{event.threadName}</span>
          </>
        )}{' '}
        <span className="text-xs text-fg-faint">{formatTime(event.createdAt)}</span>
      </p>
    </div>
  );
}

/** Tarjeta del hilo que nació de un mensaje, debajo del mensaje original. */
export function MessageThreadCard({ thread }: { thread: MessageThreadLink }) {
  return (
    <button
      className="mt-2 flex max-w-md items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left transition-colors hover:bg-white/[0.06]"
      onClick={thread.onOpen}
      type="button"
    >
      <span
        className={
          thread.resolved
            ? 'grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-success-500/15 text-success-300'
            : 'grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary-500/15 text-primary-300'
        }
      >
        <Icon name={thread.resolved ? 'check' : 'thread'} size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg">{thread.name}</span>
        <span className="block text-[11px] text-fg-faint">
          {thread.archived ? 'Hilo archivado' : 'Ver hilo'}
          {thread.resolved && <span className="text-success-300"> · Resuelto</span>}
        </span>
      </span>
    </button>
  );
}
