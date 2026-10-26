import { createContext } from 'react';

import { resolveNotificationLevel } from './resolveNotificationLevel';
import type {
  ChannelNotificationSetting,
  EffectiveNotificationLevel,
  NotificationSettingInput,
  ServerNotificationSetting,
} from '../types/notificationSettings';

export interface NotificationSettingsContextValue {
  /** Lo configurado para el servidor (undefined si hereda el default). */
  serverSetting: (serverId: string) => ServerNotificationSetting | undefined;
  /** Lo configurado para el canal (undefined si hereda del servidor). */
  channelSetting: (channelId: string) => ChannelNotificationSetting | undefined;
  /** Nivel efectivo del canal; sin channelId, el del servidor. */
  effectiveLevel: (serverId: string, channelId?: string) => EffectiveNotificationLevel;
  /**
   * Cambio optimista: se ve en el acto y vuelve atrás si el backend lo rechaza (y
   * la promesa rechaza). `{ level: null, muted: false }` vuelve a heredar (DELETE).
   */
  updateServer: (serverId: string, setting: NotificationSettingInput) => Promise<void>;
  updateChannel: (
    serverId: string,
    channelId: string,
    setting: NotificationSettingInput,
  ) => Promise<void>;
}

const unavailable = async () => {
  throw new Error('NotificationSettingsProvider is not mounted');
};

/** Sin provider: todo hereda el default y no se puede cambiar nada. */
export const NotificationSettingsContext = createContext<NotificationSettingsContextValue>({
  serverSetting: () => undefined,
  channelSetting: () => undefined,
  effectiveLevel: () => resolveNotificationLevel({}),
  updateServer: unavailable,
  updateChannel: unavailable,
});
