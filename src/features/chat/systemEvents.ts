import type { Message } from '@discordia/core';

/**
 * Aviso del sistema intercalado entre los mensajes, como los de Discord
 * ("X inició un hilo", "X cambió el nombre del hilo"). No vive en messaging:
 * lo arma la pantalla a partir de los hilos del canal.
 */
export type ChannelSystemEvent =
  | {
      id: string;
      kind: 'thread-created';
      createdAt: string;
      actorId: string;
      threadName: string;
      onOpenThread: () => void;
      onOpenThreads?: () => void;
    }
  | {
      id: string;
      kind: 'thread-renamed';
      createdAt: string;
      actorId: string;
      threadName: string;
    }
  | {
      id: string;
      kind: 'thread-resolved' | 'thread-reopened';
      createdAt: string;
      actorId: string;
    }
  | {
      id: string;
      kind: 'thread-answer-accepted';
      createdAt: string;
      actorId: string;
      /** Mensaje destacado como respuesta: el aviso salta a él. */
      messageId: string;
    };

/** Hilo creado a partir de un mensaje: se muestra debajo de ese mensaje. */
export interface MessageThreadLink {
  /** Id del hilo: su estado de no leídos. */
  id: string;
  name: string;
  archived: boolean;
  /** Hilo resuelto (estilo Stack Overflow). */
  resolved?: boolean;
  onOpen: () => void;
}

export type TimelineItem =
  { type: 'message'; message: Message } | { type: 'system'; event: ChannelSystemEvent };

const time = (iso: string) => {
  const value = Date.parse(iso);
  return Number.isNaN(value) ? 0 : value;
};

/**
 * Intercala los avisos con los mensajes por fecha. Si todavía hay historial sin
 * cargar, los avisos anteriores al mensaje más viejo esperan a que se cargue.
 */
export function buildTimeline(
  messages: readonly Message[],
  events: readonly ChannelSystemEvent[],
  hasMore: boolean,
): TimelineItem[] {
  if (events.length === 0) return messages.map((message) => ({ type: 'message', message }));
  const oldest = hasMore && messages.length > 0 ? time(messages[0].createdAt) : null;
  const pendingEvents = events
    .filter((event) => oldest === null || time(event.createdAt) >= oldest)
    .sort((a, b) => time(a.createdAt) - time(b.createdAt));
  const items: TimelineItem[] = [];
  let next = 0;
  for (const message of messages) {
    const at = time(message.createdAt);
    while (next < pendingEvents.length && time(pendingEvents[next].createdAt) < at)
      items.push({ type: 'system', event: pendingEvents[next++] });
    items.push({ type: 'message', message });
  }
  while (next < pendingEvents.length) items.push({ type: 'system', event: pendingEvents[next++] });
  return items;
}
