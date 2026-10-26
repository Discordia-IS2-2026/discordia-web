import { useCallback, useContext, useEffect, useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { NotificationEventsContext } from './NotificationEventsContext';
import type { ChannelNotificationEvent } from '../types/notificationSettings';

export type ChannelNotification = ChannelNotificationEvent;

export interface UseChannelNotificationsResult {
  /** Avisos activos (sin descartar), del más viejo al más nuevo. */
  notifications: ChannelNotification[];
  dismiss: (messageId: string) => void;
  dismissAll: () => void;
}

/** Tope de avisos en memoria para no crecer sin límite si nadie los descarta. */
const MAX_BUFFERED_NOTIFICATIONS = 20;

const isChannelNotification = (event: unknown): event is ChannelNotificationEvent => {
  if (typeof event !== 'object' || event === null) return false;
  const candidate = event as Record<string, unknown>;
  return ['serverId', 'channelId', 'messageId', 'authorId', 'createdAt'].every(
    (key) => typeof candidate[key] === 'string',
  );
};

/**
 * Avisos `channel.notification`: mensajes nuevos en canales con nivel `all`
 * (#65). El backend ya filtra preferencias, acceso y autor, y no duplica las
 * menciones (esas van por useMentionNotifications). Mismo socket que abre
 * UnreadProvider; sin provider no llega ninguno.
 */
export function useChannelNotifications(): UseChannelNotificationsResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { subscribe } = useContext(NotificationEventsContext);
  const [notifications, setNotifications] = useState<ChannelNotification[]>([]);

  const dismiss = useCallback((messageId: string) => {
    setNotifications((current) => current.filter((item) => item.messageId !== messageId));
  }, []);
  const dismissAll = useCallback(() => setNotifications([]), []);

  // Otro usuario (o logout): los avisos anteriores no son suyos.
  useEffect(() => setNotifications([]), [userId]);

  useEffect(() => {
    if (!userId) return;

    return subscribe({
      onChannelNotification: (event) => {
        if (!isChannelNotification(event) || event.authorId === userId) return;
        setNotifications((current) => {
          if (current.some((item) => item.messageId === event.messageId)) return current;
          const { serverId, channelId, messageId, authorId, createdAt } = event;
          const next = [...current, { serverId, channelId, messageId, authorId, createdAt }];
          return next.slice(-MAX_BUFFERED_NOTIFICATIONS);
        });
      },
    });
  }, [subscribe, userId]);

  return { notifications, dismiss, dismissAll };
}
