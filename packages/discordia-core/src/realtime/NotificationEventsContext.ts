import { createContext } from 'react';

import type { FriendUpdatedEvent } from '../types/friends';
import type {
  ChannelNotificationEvent,
  NotificationSettingsUpdatedEvent,
} from '../types/notificationSettings';

/** Eventos del socket de notificaciones para las preferencias (#64/#65). */
export interface NotificationEventListeners {
  /** Cada (re)conexión del socket: lo perdido mientras tanto se recupera con un GET. */
  onConnect?: () => void;
  onPlatformStatusUpdated?: () => void;
  onSettingsUpdated?: (event: NotificationSettingsUpdatedEvent) => void;
  onChannelNotification?: (event: ChannelNotificationEvent) => void;
  /**
   * Llegó un mensaje que merece sonar (ver useMessageAlerts): una mención con aviso,
   * un mensaje de un canal con nivel `all` o un DM. Nunca los propios ni los de la
   * conversación que el usuario está mirando.
   */
  onMessageAlert?: (alert: MessageAlert) => void;
  /** Cambio de amistad (US Amigos): un aviso, FriendsProvider vuelve a pedir la lista. */
  onFriendUpdated?: (event: FriendUpdatedEvent) => void;
}

export interface MessageAlert {
  kind: 'mention' | 'channel' | 'direct';
  messageId: string;
  /** Canal (mención o canal) o conversación (DM). */
  targetId: string;
  authorId: string;
}

export interface NotificationEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: NotificationEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const NotificationEventsContext = createContext<NotificationEventsContextValue>({
  subscribe: () => () => undefined,
});
