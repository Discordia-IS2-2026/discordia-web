import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { notificationSettingsApi } from '../api/notificationSettings';
import { AuthContext } from '../auth/AuthContext';
import { NotificationEventsContext } from '../realtime/NotificationEventsContext';
import { NotificationSettingsContext } from './NotificationSettingsContext';
import type { NotificationSettingsContextValue } from './NotificationSettingsContext';
import { resolveNotificationLevel } from './resolveNotificationLevel';
import type {
  NotificationLevel,
  NotificationScope,
  NotificationSettingInput,
  NotificationSettingsResponse,
  NotificationSettingsUpdatedEvent,
} from '../types/notificationSettings';

const LEVELS: readonly NotificationLevel[] = ['all', 'mentions', 'none'];

const logError = (message: string, error: unknown): void => {
  console.warn(`[notification-settings] ${message}`, error);
};

/** Lo guardado por scope: `${scopeType}:${scopeId}`. */
interface StoredSetting extends NotificationSettingInput {
  serverId: string;
}
type Settings = ReadonlyMap<string, StoredSetting>;

const keyOf = (scopeType: NotificationScope, scopeId: string) =>
  `${scopeType}:${scopeId.toLowerCase()}`;

const isEmpty = ({ level, muted }: NotificationSettingInput) => level === null && !muted;

const isSettingsUpdated = (event: unknown): event is NotificationSettingsUpdatedEvent => {
  if (typeof event !== 'object' || event === null) return false;
  const candidate = event as Record<string, unknown>;
  return (
    (candidate.scopeType === 'server' || candidate.scopeType === 'channel') &&
    typeof candidate.scopeId === 'string' &&
    typeof candidate.serverId === 'string' &&
    (candidate.level === null || LEVELS.includes(candidate.level as NotificationLevel)) &&
    typeof candidate.muted === 'boolean'
  );
};

const fromResponse = (response: NotificationSettingsResponse): Map<string, StoredSetting> => {
  const settings = new Map<string, StoredSetting>();
  for (const { serverId, level, muted } of response.servers) {
    settings.set(keyOf('server', serverId), { serverId, level, muted });
  }
  for (const { serverId, channelId, level, muted } of response.channels) {
    settings.set(keyOf('channel', channelId), { serverId, level, muted });
  }
  return settings;
};

const withSetting = (
  settings: Settings,
  key: string,
  setting: StoredSetting | undefined,
): Map<string, StoredSetting> => {
  const next = new Map(settings);
  if (!setting || isEmpty(setting)) next.delete(key);
  else next.set(key, setting);
  return next;
};

export interface NotificationSettingsProviderProps extends PropsWithChildren {
  /** Inyectable para tests (o para otra plataforma). */
  api?: typeof notificationSettingsApi;
}

/**
 * Preferencias de notificación (#64/#65): GET /notification-settings al iniciar
 * sesión y en cada (re)conexión del socket de notificaciones, más
 * `notification_settings.updated` de las otras pestañas y dispositivos. Va dentro
 * de UnreadProvider, que es quien tiene el socket.
 */
export function NotificationSettingsProvider({
  children,
  api = notificationSettingsApi,
}: NotificationSettingsProviderProps) {
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const { subscribe } = useContext(NotificationEventsContext);

  const [settings, setSettings] = useState<Settings>(() => new Map());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const apiRef = useRef(api);
  apiRef.current = api;
  const fetchRef = useRef<AbortController | null>(null);
  /** Cambios propios sin confirmar: un GET que llega antes no los pisa. */
  const pendingRef = useRef(new Map<string, { setting: StoredSetting; id: number }>());
  const nextIdRef = useRef(0);

  const apply = useCallback((key: string, setting: StoredSetting | undefined) => {
    setSettings((current) => {
      const next = withSetting(current, key, setting);
      settingsRef.current = next;
      return next;
    });
  }, []);

  const refresh = useCallback(() => {
    fetchRef.current?.abort();
    const controller = new AbortController();
    fetchRef.current = controller;
    apiRef.current
      .list(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        let next: Settings = fromResponse(response);
        for (const [key, { setting }] of pendingRef.current) next = withSetting(next, key, setting);
        settingsRef.current = next;
        setSettings(next);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logError('could not load notification settings', error);
      });
  }, []);

  useEffect(() => {
    pendingRef.current.clear();
    const empty = new Map<string, StoredSetting>();
    settingsRef.current = empty;
    setSettings(empty);
    if (!userId) return;
    refresh();
    const unsubscribe = subscribe({
      onConnect: refresh,
      onSettingsUpdated: (event) => {
        if (!isSettingsUpdated(event)) return;
        const key = keyOf(event.scopeType, event.scopeId);
        // Un cambio propio todavía en vuelo gana: su respuesta (o su rollback) decide.
        if (pendingRef.current.has(key)) return;
        apply(key, { serverId: event.serverId, level: event.level, muted: event.muted });
      },
    });
    return () => {
      unsubscribe();
      fetchRef.current?.abort();
    };
  }, [userId, subscribe, refresh, apply]);

  const update = useCallback(
    async (
      scopeType: NotificationScope,
      scopeId: string,
      serverId: string,
      setting: NotificationSettingInput,
    ) => {
      const key = keyOf(scopeType, scopeId);
      const previous = settingsRef.current.get(key);
      const optimistic: StoredSetting = { serverId, level: setting.level, muted: setting.muted };
      const id = ++nextIdRef.current;
      pendingRef.current.set(key, { setting: optimistic, id });
      apply(key, optimistic);

      const isLatest = () => pendingRef.current.get(key)?.id === id;
      try {
        const reset = isEmpty(setting);
        if (scopeType === 'server') {
          if (reset) await apiRef.current.deleteServer(scopeId);
          else await apiRef.current.putServer(scopeId, setting);
        } else if (reset) await apiRef.current.deleteChannel(scopeId);
        else await apiRef.current.putChannel(serverId, scopeId, setting);
        if (isLatest()) pendingRef.current.delete(key);
      } catch (error) {
        // Solo vuelve atrás si nadie cambió el mismo scope después.
        if (isLatest()) {
          pendingRef.current.delete(key);
          apply(key, previous);
        }
        logError('could not save the notification setting', error);
        throw error;
      }
    },
    [apply],
  );

  const value = useMemo<NotificationSettingsContextValue>(() => {
    const server = (serverId: string) => settings.get(keyOf('server', serverId));
    const channel = (channelId: string) => settings.get(keyOf('channel', channelId));
    return {
      serverSetting: (serverId) => {
        const setting = server(serverId);
        return (
          setting && { serverId: setting.serverId, level: setting.level, muted: setting.muted }
        );
      },
      channelSetting: (channelId) => {
        const setting = channel(channelId);
        return (
          setting && {
            serverId: setting.serverId,
            channelId,
            level: setting.level,
            muted: setting.muted,
          }
        );
      },
      effectiveLevel: (serverId, channelId) =>
        resolveNotificationLevel({
          server: server(serverId),
          channel: channelId ? channel(channelId) : undefined,
        }),
      updateServer: (serverId, setting) => update('server', serverId, serverId, setting),
      updateChannel: (serverId, channelId, setting) =>
        update('channel', channelId, serverId, setting),
    };
  }, [settings, update]);

  return (
    <NotificationSettingsContext.Provider value={value}>
      {children}
    </NotificationSettingsContext.Provider>
  );
}
