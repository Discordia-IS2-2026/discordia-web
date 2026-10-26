import { useCallback, useContext, useEffect, useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { MentionEventsContext } from './MentionEventsContext';
import type { MentionReceivedEvent } from '../types/readState';

/**
 * Aviso `mention.received` de discordia-notifications (ver
 * docs/contracts/socket-events.md). `createdAt` es el del mensaje.
 */
export type MentionNotification = Omit<MentionReceivedEvent, 'notify'>;

export interface UseMentionNotificationsResult {
  /** Avisos activos (sin descartar), del más viejo al más nuevo. */
  mentions: MentionNotification[];
  dismiss: (messageId: string) => void;
  dismissAll: () => void;
}

/** Tope de avisos en memoria para no crecer sin límite si nadie los descarta. */
const MAX_BUFFERED_MENTIONS = 20;

/**
 * Junta los avisos de mención que llegan por el socket de notificaciones (el
 * mismo que abre UnreadProvider; sin provider no llega ninguno). Entrega
 * at-most-once: lo que se pierde aparece igual en el mentionCount de los
 * no leídos. El resaltado del mensaje en el canal lo da `message.created` de
 * messaging, no este evento. Con `notify: false` (canal o servidor silenciado,
 * nivel `none`, sin acceso) no hay aviso, pero el contador cuenta igual.
 */
export function useMentionNotifications(): UseMentionNotificationsResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { subscribe } = useContext(MentionEventsContext);
  const [mentions, setMentions] = useState<MentionNotification[]>([]);

  const dismiss = useCallback((messageId: string) => {
    setMentions((current) => current.filter((mention) => mention.messageId !== messageId));
  }, []);
  const dismissAll = useCallback(() => setMentions([]), []);

  // Otro usuario (o logout): los avisos anteriores no son suyos.
  useEffect(() => setMentions([]), [userId]);

  useEffect(() => {
    if (!userId) return;

    return subscribe((event) => {
      // El backend ya excluye la auto-mención; se defiende igual.
      if (event.authorId === userId || event.notify === false) return;
      setMentions((current) => {
        if (current.some((mention) => mention.messageId === event.messageId)) return current;
        const { serverId, channelId, messageId, authorId, createdAt } = event;
        const next = [...current, { serverId, channelId, messageId, authorId, createdAt }];
        return next.slice(-MAX_BUFFERED_MENTIONS);
      });
    });
  }, [subscribe, userId]);

  return { mentions, dismiss, dismissAll };
}
