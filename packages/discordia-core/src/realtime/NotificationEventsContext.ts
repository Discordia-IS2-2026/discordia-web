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
  /** Cambio de amistad (US Amigos): un aviso, FriendsProvider vuelve a pedir la lista. */
  onFriendUpdated?: (event: FriendUpdatedEvent) => void;
}

export interface NotificationEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: NotificationEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const NotificationEventsContext = createContext<NotificationEventsContextValue>({
  subscribe: () => () => undefined,
});
