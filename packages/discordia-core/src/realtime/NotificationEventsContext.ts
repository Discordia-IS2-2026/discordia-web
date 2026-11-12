import { createContext } from 'react';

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
}

export interface NotificationEventsContextValue {
  /** Devuelve la función para desuscribirse. */
  subscribe: (listeners: NotificationEventListeners) => () => void;
}

/** Sin provider (tests, pantallas fuera del shell): nunca llega ningún evento. */
export const NotificationEventsContext = createContext<NotificationEventsContextValue>({
  subscribe: () => () => undefined,
});
