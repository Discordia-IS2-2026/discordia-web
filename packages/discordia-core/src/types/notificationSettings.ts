/** Nivel de notificación de un canal o servidor (#65). */
export type NotificationLevel = 'all' | 'mentions' | 'none';

export type NotificationScope = 'server' | 'channel';

/** Lo que el usuario eligió para un servidor o canal. `level: null` hereda. */
export interface NotificationSettingInput {
  level: NotificationLevel | null;
  muted: boolean;
}

export interface ServerNotificationSetting extends NotificationSettingInput {
  serverId: string;
}

export interface ChannelNotificationSetting extends NotificationSettingInput {
  serverId: string;
  channelId: string;
}

/** GET /notification-settings: solo lo configurado; lo que falta hereda. */
export interface NotificationSettingsResponse {
  servers: ServerNotificationSetting[];
  channels: ChannelNotificationSetting[];
}

/**
 * Evento `notification_settings.updated` (otras pestañas y dispositivos).
 * `level: null` y `muted: false` es "sin configurar": se borró y hereda.
 */
export interface NotificationSettingsUpdatedEvent extends NotificationSettingInput {
  scopeType: NotificationScope;
  scopeId: string;
  serverId: string;
}

/** Evento `channel.notification`: mensaje nuevo en un canal con nivel `all`. Solo ids. */
export interface ChannelNotificationEvent {
  serverId: string;
  channelId: string;
  messageId: string;
  authorId: string;
  /** createdAt del mensaje (ISO 8601). */
  createdAt: string;
}

/** De dónde sale el nivel efectivo. */
export type NotificationLevelSource = 'channel' | 'server' | 'default';

export interface EffectiveNotificationLevel {
  level: NotificationLevel;
  /** Silenciado por el canal o por el servidor. */
  muted: boolean;
  source: NotificationLevelSource;
}
