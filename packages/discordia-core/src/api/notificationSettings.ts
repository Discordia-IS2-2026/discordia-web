import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  ChannelNotificationSetting,
  NotificationSettingInput,
  NotificationSettingsResponse,
  ServerNotificationSetting,
} from '../types/notificationSettings';

/** Preferencias de notificación de discordia-notifications a través del gateway. */
export const notificationSettingsApi = {
  list: (signal?: AbortSignal) =>
    apiClient.get<NotificationSettingsResponse>('/notification-settings', {
      headers: getAuthHeaders(),
      signal,
    }),

  /** 404 si el usuario no es miembro activo del servidor. */
  putServer: (serverId: string, setting: NotificationSettingInput) =>
    apiClient.put<ServerNotificationSetting>(
      `/notification-settings/servers/${encodeURIComponent(serverId)}`,
      setting,
      { headers: getAuthHeaders() },
    ),

  /** Vuelve al default. Idempotente. */
  deleteServer: (serverId: string) =>
    apiClient.delete<void>(`/notification-settings/servers/${encodeURIComponent(serverId)}`, {
      headers: getAuthHeaders(),
    }),

  putChannel: (serverId: string, channelId: string, setting: NotificationSettingInput) =>
    apiClient.put<ChannelNotificationSetting>(
      `/notification-settings/channels/${encodeURIComponent(channelId)}`,
      { serverId, ...setting },
      { headers: getAuthHeaders() },
    ),

  /** Vuelve a heredar del servidor. Idempotente. */
  deleteChannel: (channelId: string) =>
    apiClient.delete<void>(`/notification-settings/channels/${encodeURIComponent(channelId)}`, {
      headers: getAuthHeaders(),
    }),
};
