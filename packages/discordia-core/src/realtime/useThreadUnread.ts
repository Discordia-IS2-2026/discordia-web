import { useUnread } from './useUnread';

/**
 * Estado de no leídos de un hilo, con la convención de los canales: los hilos
 * tienen su propio read-state por id (UnreadProvider). Se actualiza en vivo y,
 * con el hilo abierto (canal activo), queda en nada.
 */
export function useThreadUnread(threadId: string): { unread: boolean; mentions: number } {
  const { isChannelUnread, channelMentionCount } = useUnread();
  const unread = isChannelUnread(threadId);
  return { unread, mentions: unread ? channelMentionCount(threadId) : 0 };
}
