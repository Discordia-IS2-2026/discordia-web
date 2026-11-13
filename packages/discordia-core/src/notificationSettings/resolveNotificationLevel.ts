import type {
  EffectiveNotificationLevel,
  NotificationLevel,
  NotificationSettingInput,
} from '../types/notificationSettings';

export const DEFAULT_NOTIFICATION_LEVEL: NotificationLevel = 'mentions';

/**
 * Nivel efectivo, con las mismas reglas que discordia-notifications (ADR 0005):
 * silenciar el servidor es absoluto; si no, gana el canal (silenciado o su nivel),
 * después el nivel del servidor y por último el default (`mentions`).
 */
export function resolveNotificationLevel({
  server,
  channel,
}: {
  server?: NotificationSettingInput | null;
  channel?: NotificationSettingInput | null;
}): EffectiveNotificationLevel {
  if (server?.muted) return { level: 'none', muted: true, source: 'server' };
  if (channel?.muted) return { level: 'none', muted: true, source: 'channel' };
  if (channel?.level) return { level: channel.level, muted: false, source: 'channel' };
  if (server?.level) return { level: server.level, muted: false, source: 'server' };
  return { level: DEFAULT_NOTIFICATION_LEVEL, muted: false, source: 'default' };
}
