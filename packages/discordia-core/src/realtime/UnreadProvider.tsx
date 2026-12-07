import { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { readStatesApi } from '../api/readStates';
import { latestAccessToken } from './socketToken';
import { AuthContext } from '../auth/AuthContext';
import { MembershipEventsContext } from './MembershipEventsContext';
import { MentionEventsContext } from './MentionEventsContext';
import { NotificationEventsContext } from './NotificationEventsContext';
import type {
  MessageAlert,
  NotificationEventListeners,
  NotificationEventsContextValue,
} from './NotificationEventsContext';
import type { MentionEventsContextValue, MentionListener } from './MentionEventsContext';
import type {
  MembershipEventListeners,
  MembershipEventsContextValue,
} from './MembershipEventsContext';
import { createNotificationsSocket } from './notificationsSocket';
import type { NotificationsSocket, NotificationsSocketFactory } from './notificationsSocket';
import { UnreadContext } from './UnreadContext';
import type { UnreadContextValue } from './UnreadContext';
import {
  ackAllWatermark,
  ackDirectWatermark,
  ackWatermark,
  directUnreadCount,
  channelMentionCount,
  groupUnread,
  initialUnreadState,
  isUnread,
  serverMentionCounts,
  totalDirectUnread,
  unreadDirects,
  unreadReducer,
  unreadServerIds,
} from './unreadReducer';
import type {
  MemberAddedEvent,
  MemberRemovedEvent,
  MembershipRevokedEvent,
  ServerDeletedEvent,
  ServerReactivatedEvent,
  ServerSuspendedEvent,
  ServerUpdatedEvent,
} from '../types/membershipEvents';
import type {
  ChannelActivityEvent,
  DmActivityEvent,
  DmReadStateUpdatedEvent,
  MentionReceivedEvent,
  ReadStateUpdatedEvent,
} from '../types/readState';
import type { ReportCreatedEvent, ReportResolvedEvent } from '../types/report';
import type {
  ChannelNotificationEvent,
  NotificationSettingsUpdatedEvent,
} from '../types/notificationSettings';
import { refreshMyMemberTimeout } from '../servers/useMyMemberTimeout';
import type { FriendUpdatedEvent } from '../types/friends';
import type {
  OwnershipTransferReadStateEvent,
  OwnershipTransferUpdatedEvent,
} from '../types/ownershipTransfer';
import type { MemberTimeoutChangedEvent } from '../types/memberTimeout';

/** Espera antes de reintentar cuando el servidor rechazó el handshake (no reintenta solo). */
const REJECTED_RETRY_MS = 5_000;

const defaultIsVisible = (): boolean =>
  typeof document === 'undefined' || document.visibilityState === 'visible';

/** Como mucho un GET /read-states por vuelta a la app en este intervalo. */
export const RESUME_REFRESH_MIN_INTERVAL_MS = 5_000;

/**
 * Web: la pestaña vuelve a estar a la vista o la ventana recupera el foco. Sin DOM
 * (mobile) no hace nada: la plataforma pasa la suya (AppState).
 */
const defaultSubscribeResume = (onResume: () => void): (() => void) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  const onVisibility = () => {
    if (document.visibilityState === 'visible') onResume();
  };
  window.addEventListener('focus', onResume);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('focus', onResume);
    document.removeEventListener('visibilitychange', onVisibility);
  };
};

const logError = (message: string, error: unknown): void => {
  console.warn(`[unread] ${message}`, error);
};

const isMentionReceived = (event: unknown): event is MentionReceivedEvent => {
  if (typeof event !== 'object' || event === null) return false;
  const candidate = event as Record<string, unknown>;
  return ['serverId', 'channelId', 'messageId', 'authorId', 'createdAt'].every(
    (key) => typeof candidate[key] === 'string',
  );
};

const hasStrings = (event: unknown, keys: readonly string[]): boolean => {
  if (typeof event !== 'object' || event === null) return false;
  const candidate = event as Record<string, unknown>;
  return keys.every((key) => typeof candidate[key] === 'string');
};

const isDmActivity = (event: unknown): event is DmActivityEvent =>
  hasStrings(event, ['conversationId', 'senderId', 'messageId', 'createdAt']);

const isDmReadStateUpdated = (event: unknown): event is DmReadStateUpdatedEvent =>
  hasStrings(event, ['conversationId', 'lastReadAt']) &&
  Number.isInteger((event as { unreadCount?: unknown }).unreadCount) &&
  (event as { unreadCount: number }).unreadCount >= 0;

const hasServerId = (event: unknown): event is { serverId: string } =>
  typeof event === 'object' &&
  event !== null &&
  typeof (event as { serverId?: unknown }).serverId === 'string';

const isNullableString = (value: unknown): boolean => value === null || typeof value === 'string';

const isServerUpdated = (event: unknown): event is ServerUpdatedEvent =>
  hasStrings(event, ['serverId', 'name', 'updatedAt']) &&
  !Number.isNaN(Date.parse((event as { updatedAt: string }).updatedAt)) &&
  isNullableString((event as { iconUrl?: unknown }).iconUrl) &&
  isNullableString((event as { bannerUrl?: unknown }).bannerUrl);

const isReportCreated = (event: unknown): event is ReportCreatedEvent =>
  hasStrings(event, ['serverId', 'reportId', 'createdAt']) &&
  ['MESSAGE', 'USER'].includes((event as { targetType?: unknown }).targetType as string);

const isMemberTimeoutChanged = (event: unknown): event is MemberTimeoutChangedEvent =>
  hasStrings(event, ['serverId', 'userId']);

const FRIEND_UPDATE_KINDS = ['request_received', 'request_sent', 'request_accepted', 'removed'];

const isFriendUpdated = (event: unknown): event is FriendUpdatedEvent =>
  hasStrings(event, ['kind', 'userId', 'at']) &&
  FRIEND_UPDATE_KINDS.includes((event as { kind: string }).kind);

const isUnreadCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

const OWNERSHIP_TRANSFER_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'];

const isOwnershipTransferUpdated = (event: unknown): event is OwnershipTransferUpdatedEvent =>
  hasStrings(event, ['transferId', 'serverId', 'status']) &&
  OWNERSHIP_TRANSFER_STATUSES.includes((event as { status: string }).status) &&
  isNullableString((event as { reason?: unknown }).reason ?? null) &&
  isUnreadCount((event as { unreadCount?: unknown }).unreadCount);

const isOwnershipTransferReadState = (event: unknown): event is OwnershipTransferReadStateEvent =>
  typeof event === 'object' &&
  event !== null &&
  isUnreadCount((event as { unreadCount?: unknown }).unreadCount);

const isReportResolved = (event: unknown): event is ReportResolvedEvent =>
  hasStrings(event, ['serverId', 'reportId', 'resolvedBy', 'resolvedAt']) &&
  ['RESOLVED', 'DISMISSED'].includes((event as { status?: unknown }).status as string);

export interface UnreadProviderProps extends PropsWithChildren {
  /** Inyectables para tests (o para otra plataforma). */
  api?: Pick<typeof readStatesApi, 'list' | 'ack' | 'ackAll' | 'ackDirect'>;
  createSocket?: NotificationsSocketFactory;
  /** Si la app está a la vista (web: document.visibilityState). */
  isVisible?: () => boolean;
  /**
   * Avisa cuando el usuario vuelve a la app (web: foco o pestaña visible). Ahí se
   * vuelve a pedir GET /read-states: lo que cambió de permisos mientras tanto (un
   * canal que ya no ve, H-06) se corrige sin recargar. Devuelve cómo desuscribirse.
   */
  subscribeResume?: (onResume: () => void) => () => void;
}

/**
 * Indicadores de no leídos: GET /read-states al montar y en cada (re)conexión
 * del socket de notificaciones, más los eventos en vivo. Si el GET o el socket
 * fallan, se loguea y la app sigue sin indicadores hasta la próxima conexión.
 *
 * El mismo socket trae los cambios de membresía (membership.revoked,
 * member.added y member.removed), de suspensión del servidor (server.suspended
 * y server.reactivated), las ediciones del servidor (server.updated) y los avisos
 * de mención (mention.received): se reparten
 * a quien los escuche con useMembershipEvents y useMentionNotifications. También
 * las preferencias de notificación (notification_settings.updated, más cada
 * reconexión) y los avisos de nivel `all` (channel.notification), para
 * NotificationSettingsProvider y useChannelNotifications.
 */
export function UnreadProvider({
  children,
  api = readStatesApi,
  createSocket = createNotificationsSocket,
  isVisible = defaultIsVisible,
  subscribeResume = defaultSubscribeResume,
}: UnreadProviderProps) {
  // Sin AuthProvider (algunos tests de pantallas) queda inactivo: sin
  // sesión no hay GET ni socket, y los indicadores quedan vacíos.
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const accessToken = auth?.accessToken ?? null;
  const hasSession = Boolean(accessToken);
  // El socket no se recrea al renovar el token: se lee de acá (ver socketToken.ts).
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    accessTokenRef.current = accessToken;
  });

  const [state, dispatch] = useReducer(unreadReducer, initialUnreadState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const activeChannelRef = useRef<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeConversationRef = useRef<string | null>(null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;
  const apiRef = useRef(api);
  apiRef.current = api;

  const fetchRef = useRef<AbortController | null>(null);
  const membershipListenersRef = useRef(new Set<MembershipEventListeners>());
  const mentionListenersRef = useRef(new Set<MentionListener>());
  const notificationListenersRef = useRef(new Set<NotificationEventListeners>());
  /** Último lastMessageId acked por canal: no repetir el mismo ack. */
  const ackedRef = useRef(new Map<string, string>());
  /** Último lastMessageId acked por conversación de DM: no repetir el mismo ack. */
  const ackedDirectRef = useRef(new Map<string, string>());

  const refresh = useCallback(() => {
    fetchRef.current?.abort();
    const controller = new AbortController();
    fetchRef.current = controller;
    const since = stateRef.current.seq;

    apiRef.current
      .list(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        dispatch({
          type: 'snapshot',
          servers: response.servers,
          directs: response.directs ?? [],
          since,
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logError('could not load read states', error);
      });
  }, []);

  // Otro usuario (o logout): nada del estado anterior sirve.
  useEffect(() => {
    dispatch({ type: 'reset' });
    ackedRef.current.clear();
    ackedDirectRef.current.clear();
  }, [userId]);

  useEffect(() => {
    if (!userId || !hasSession) return;

    let socket: NotificationsSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const notifyNotification = (notify: (listeners: NotificationEventListeners) => void) => {
      for (const listeners of notificationListenersRef.current) {
        try {
          notify(listeners);
        } catch (error) {
          logError('notification event listener failed', error);
        }
      }
    };
    const onConnect = () => {
      refresh();
      notifyNotification((listeners) => listeners.onConnect?.());
    };
    const onSettingsUpdated = (event: NotificationSettingsUpdatedEvent) =>
      notifyNotification((listeners) => listeners.onSettingsUpdated?.(event));
    const onPlatformStatusUpdated = () =>
      notifyNotification((listeners) => listeners.onPlatformStatusUpdated?.());
    // Sonido de mensaje: una vez por mensaje (una mención y su aviso de canal no
    // suenan dos veces), nunca los propios ni los de la conversación a la vista.
    const recentAlerts: string[] = [];
    const alertMessage = (alert: MessageAlert, activeId: string | null) => {
      const me = userIdRef.current?.toLowerCase();
      if (alert.authorId.toLowerCase() === me) return;
      if (alert.targetId === activeId && isVisibleRef.current()) return;
      if (recentAlerts.includes(alert.messageId)) return;
      recentAlerts.push(alert.messageId);
      if (recentAlerts.length > 50) recentAlerts.shift();
      notifyNotification((listeners) => listeners.onMessageAlert?.(alert));
    };
    const onChannelNotification = (event: ChannelNotificationEvent) => {
      notifyNotification((listeners) => listeners.onChannelNotification?.(event));
      if (typeof event?.messageId === 'string' && typeof event.authorId === 'string')
        alertMessage(
          {
            kind: 'channel',
            messageId: event.messageId,
            targetId: event.channelId,
            authorId: event.authorId,
          },
          activeChannelRef.current,
        );
    };
    // Amigos: solo les llega a los dos usuarios de la relación (room user:{id}).
    const onFriendUpdated = (event: unknown) => {
      if (!isFriendUpdated(event)) return;
      notifyNotification((listeners) => listeners.onFriendUpdated?.(event));
    };
    // Transferencias de propiedad: solo a los dos usuarios de la transferencia.
    const onOwnershipTransferUpdated = (event: unknown) => {
      if (!isOwnershipTransferUpdated(event)) return;
      notifyNotification((listeners) => listeners.onOwnershipTransferUpdated?.(event));
    };
    const onOwnershipTransferReadState = (event: unknown) => {
      if (!isOwnershipTransferReadState(event)) return;
      notifyNotification((listeners) => listeners.onOwnershipTransferReadState?.(event));
    };
    const activityContext = () => ({
      currentUserId: userIdRef.current,
      activeChannelId: activeChannelRef.current,
      isVisible: isVisibleRef.current(),
    });
    const onActivity = (event: ChannelActivityEvent) =>
      dispatch({ type: 'activity', event, context: activityContext() });
    const onDmActivity = (event: unknown) => {
      if (!isDmActivity(event)) return;
      alertMessage(
        {
          kind: 'direct',
          messageId: event.messageId,
          targetId: event.conversationId,
          authorId: event.senderId,
        },
        activeConversationRef.current,
      );
      dispatch({
        type: 'dmActivity',
        event,
        context: {
          currentUserId: userIdRef.current,
          activeConversationId: activeConversationRef.current,
          isVisible: isVisibleRef.current(),
        },
      });
    };
    const onDmReadState = (event: unknown) => {
      if (!isDmReadStateUpdated(event)) return;
      dispatch({ type: 'dmReadStateUpdated', event });
    };
    const onMention = (event: unknown) => {
      if (!isMentionReceived(event)) return;
      dispatch({ type: 'mentionReceived', event, context: activityContext() });
      if (event.notify !== false)
        alertMessage(
          {
            kind: 'mention',
            messageId: event.messageId,
            targetId: event.channelId,
            authorId: event.authorId,
          },
          activeChannelRef.current,
        );
      for (const listener of mentionListenersRef.current) {
        try {
          listener(event);
        } catch (error) {
          logError('mention listener failed', error);
        }
      }
    };
    const onReadState = (event: ReadStateUpdatedEvent) => {
      dispatch({ type: 'readStateUpdated', event });
      // El ack-all también deja leídos los avisos de transferencia (OwnershipTransfersProvider).
      if (event && 'readAllAt' in event && typeof event.readAllAt === 'string') {
        const { readAllAt } = event;
        notifyNotification((listeners) => listeners.onAllRead?.(readAllAt));
      }
    };
    const notifyMembership = (notify: (listeners: MembershipEventListeners) => void) => {
      for (const listeners of membershipListenersRef.current) {
        try {
          notify(listeners);
        } catch (error) {
          logError('membership event listener failed', error);
        }
      }
    };
    const onMembershipRevoked = (event: MembershipRevokedEvent) => {
      if (!hasServerId(event)) return;
      // Sus canales dejan de contar ya; el GET confirma con la verdad del servidor.
      dispatch({ type: 'serverRemoved', serverId: event.serverId });
      refresh();
      notifyMembership((listeners) => listeners.onRevoked?.(event));
    };
    const onMemberAdded = (event: MemberAddedEvent) => {
      if (!hasServerId(event)) return;
      notifyMembership((listeners) => listeners.onMemberAdded?.(event));
    };
    const onMemberRemoved = (event: MemberRemovedEvent) => {
      if (!hasServerId(event)) return;
      notifyMembership((listeners) => listeners.onMemberRemoved?.(event));
    };
    const onServerSuspended = (event: ServerSuspendedEvent) => {
      if (!hasServerId(event)) return;
      // Mismo criterio que una baja: sus no leídos dejan de contar ya.
      dispatch({ type: 'serverRemoved', serverId: event.serverId });
      refresh();
      notifyMembership((listeners) => listeners.onServerSuspended?.(event));
    };
    const onServerReactivated = (event: ServerReactivatedEvent) => {
      if (!hasServerId(event)) return;
      // Vuelven sus no leídos tal como estaban: el GET los trae de nuevo.
      refresh();
      notifyMembership((listeners) => listeners.onServerReactivated?.(event));
    };
    const onServerDeleted = (event: ServerDeletedEvent) => {
      if (!hasServerId(event)) return;
      // Sus canales ya no existen: dejan de contar ya y el GET lo confirma.
      dispatch({ type: 'serverRemoved', serverId: event.serverId });
      refresh();
      notifyMembership((listeners) => listeners.onServerDeleted?.(event));
    };
    const onServerUpdated = (event: unknown) => {
      // No toca los no leídos: solo nombre, ícono y banner de la lista de servidores.
      if (!isServerUpdated(event)) return;
      notifyMembership((listeners) => listeners.onServerUpdated?.(event));
    };
    // Solo les llegan a los moderadores (room user:{id}); no tocan los no leídos.
    const onReportCreated = (event: unknown) => {
      if (!isReportCreated(event)) return;
      notifyMembership((listeners) => listeners.onReportCreated?.(event));
    };
    const onReportResolved = (event: unknown) => {
      if (!isReportResolved(event)) return;
      notifyMembership((listeners) => listeners.onReportResolved?.(event));
    };
    // Aislamiento temporal (rooms server:{id} y user:{id}). Solo un aviso: si es el
    // propio usuario, se vuelve a pedir su estado y sus permisos de canales; el resto
    // (lista de miembros) lo decide cada pantalla.
    const onMemberTimeoutChanged = (event: unknown) => {
      if (!isMemberTimeoutChanged(event)) return;
      if (event.userId.toLowerCase() === userIdRef.current?.toLowerCase()) {
        void refreshMyMemberTimeout(event.serverId);
      }
      notifyMembership((listeners) => listeners.onMemberTimeoutChanged?.(event));
    };
    const onConnectError = (error: Error) => {
      logError('notifications socket connection failed', error);
      // Rechazo del servidor (token vencido, membresías no disponibles): Socket.IO
      // no reintenta solo. Se recrea con el token más nuevo guardado.
      if (socket && !socket.active) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(open, REJECTED_RETRY_MS);
      }
    };

    const close = () => {
      if (!socket) return;
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('channel.activity', onActivity);
      socket.off('mention.received', onMention);
      socket.off('dm.activity', onDmActivity);
      socket.off('dm_read_state.updated', onDmReadState);
      socket.off('read_state.updated', onReadState);
      socket.off('membership.revoked', onMembershipRevoked);
      socket.off('member.added', onMemberAdded);
      socket.off('member.removed', onMemberRemoved);
      socket.off('server.suspended', onServerSuspended);
      socket.off('server.reactivated', onServerReactivated);
      socket.off('server.deleted', onServerDeleted);
      socket.off('server.updated', onServerUpdated);
      socket.off('member.timeout.changed', onMemberTimeoutChanged);
      socket.off('report.created', onReportCreated);
      socket.off('report.resolved', onReportResolved);
      socket.off('notification_settings.updated', onSettingsUpdated);
      socket.off('platform.status.updated', onPlatformStatusUpdated);
      socket.off('channel.notification', onChannelNotification);
      socket.off('friend.updated', onFriendUpdated);
      socket.off('ownership_transfer.updated', onOwnershipTransferUpdated);
      socket.off('ownership_transfer.read_state', onOwnershipTransferReadState);
      socket.disconnect();
      socket = null;
    };

    function open() {
      close();
      try {
        socket = createSocket(latestAccessToken(accessTokenRef.current) ?? '');
      } catch (error) {
        logError('could not create notifications socket', error);
        return;
      }
      socket.on('connect', onConnect);
      socket.on('connect_error', onConnectError);
      socket.on('channel.activity', onActivity);
      socket.on('mention.received', onMention);
      socket.on('dm.activity', onDmActivity);
      socket.on('dm_read_state.updated', onDmReadState);
      socket.on('read_state.updated', onReadState);
      socket.on('membership.revoked', onMembershipRevoked);
      socket.on('member.added', onMemberAdded);
      socket.on('member.removed', onMemberRemoved);
      socket.on('server.suspended', onServerSuspended);
      socket.on('server.reactivated', onServerReactivated);
      socket.on('server.deleted', onServerDeleted);
      socket.on('server.updated', onServerUpdated);
      socket.on('member.timeout.changed', onMemberTimeoutChanged);
      socket.on('report.created', onReportCreated);
      socket.on('report.resolved', onReportResolved);
      socket.on('notification_settings.updated', onSettingsUpdated);
      socket.on('platform.status.updated', onPlatformStatusUpdated);
      socket.on('channel.notification', onChannelNotification);
      socket.on('friend.updated', onFriendUpdated);
      socket.on('ownership_transfer.updated', onOwnershipTransferUpdated);
      socket.on('ownership_transfer.read_state', onOwnershipTransferReadState);
    }

    refresh();
    open();

    return () => {
      clearTimeout(retryTimer);
      close();
      fetchRef.current?.abort();
    };
  }, [userId, hasSession, createSocket, refresh]);

  // Al volver a la app, el snapshot de nuevo (como mucho uno cada pocos segundos).
  const subscribeResumeRef = useRef(subscribeResume);
  subscribeResumeRef.current = subscribeResume;
  useEffect(() => {
    if (!userId || !hasSession) return;
    let lastRefreshAt = Date.now();
    return subscribeResumeRef.current(() => {
      const now = Date.now();
      if (now - lastRefreshAt < RESUME_REFRESH_MIN_INTERVAL_MS) return;
      lastRefreshAt = now;
      refresh();
    });
  }, [userId, hasSession, refresh]);

  const markChannelRead = useCallback(
    (channelId: string, lastMessageId: string) => {
      if (ackedRef.current.get(channelId) === lastMessageId) return;
      ackedRef.current.set(channelId, lastMessageId);

      const previous = stateRef.current.readUpTo.get(channelId);
      const applied = ackWatermark(stateRef.current, channelId, lastMessageId);
      dispatch({ type: 'ack', channelId, lastMessageId });

      apiRef.current.ack(channelId, lastMessageId).catch((error: unknown) => {
        logError('could not mark the channel as read', error);
        ackedRef.current.delete(channelId);
        dispatch({ type: 'ackFailed', channelId, applied, previous });
        refresh();
      });
    },
    [refresh],
  );

  const markDirectRead = useCallback(
    (conversationId: string, lastMessageId: string) => {
      if (ackedDirectRef.current.get(conversationId) === lastMessageId) return;
      ackedDirectRef.current.set(conversationId, lastMessageId);

      const previous = stateRef.current.directReadUpTo.get(conversationId);
      const applied = ackDirectWatermark(stateRef.current, conversationId, lastMessageId);
      const latest = stateRef.current.directs.get(conversationId);
      const partial = latest && applied !== undefined && Date.parse(latest.lastMessageAt) > applied;
      dispatch({ type: 'ackDirect', conversationId, lastMessageId });

      apiRef.current
        .ackDirect(conversationId, lastMessageId)
        .then(() => {
          if (partial) refresh(); // Reconcile the exact remaining count from the server.
        })
        .catch((error: unknown) => {
          logError('could not mark the conversation as read', error);
          ackedDirectRef.current.delete(conversationId);
          dispatch({ type: 'ackDirectFailed', conversationId, applied, previous });
          refresh();
        });
    },
    [refresh],
  );

  const markAllRead = useCallback(async () => {
    const previous = stateRef.current.readAllUpTo;
    const applied = ackAllWatermark(stateRef.current);
    dispatch({ type: 'ackAll' });
    try {
      await apiRef.current.ackAll();
    } catch (error) {
      logError('could not mark everything as read', error);
      dispatch({ type: 'ackAllFailed', applied, previous });
      refresh();
      throw error;
    }
  }, [refresh]);

  const setActiveChannel = useCallback((channelId: string | null) => {
    activeChannelRef.current = channelId;
    setActiveChannelId(channelId);
  }, []);

  const setActiveConversation = useCallback(
    (conversationId: string | null) => {
      const previous = activeConversationRef.current;
      activeConversationRef.current = conversationId;
      setActiveConversationId(conversationId);
      // Activity may have arrived while open, before the view's debounced ack.
      // Recover its persisted unread state if the user leaves before reading it.
      if (previous && previous !== conversationId && userIdRef.current && isVisibleRef.current())
        refresh();
    },
    [refresh],
  );

  const value = useMemo<UnreadContextValue>(() => {
    const mentionsByServer = serverMentionCounts(state, activeChannelId);
    let totalMentionCount = 0;
    for (const count of mentionsByServer.values()) totalMentionCount += count;
    return {
      isChannelUnread: (channelId) => isUnread(state, channelId, activeChannelId),
      unreadServerIds: unreadServerIds(state, activeChannelId),
      unreadByServer: groupUnread(state, activeChannelId),
      channelMentionCount: (channelId) => channelMentionCount(state, channelId, activeChannelId),
      serverMentionCount: (serverId) => mentionsByServer.get(serverId) ?? 0,
      totalMentionCount,
      directUnreadCount: (conversationId) =>
        directUnreadCount(state, conversationId, activeConversationId),
      totalDirectUnreadCount: totalDirectUnread(state, activeConversationId),
      unreadDirects: unreadDirects(state, activeConversationId),
      markChannelRead,
      markDirectRead,
      markAllRead,
      setActiveChannel,
      setActiveConversation,
    };
  }, [
    state,
    activeChannelId,
    activeConversationId,
    markChannelRead,
    markDirectRead,
    markAllRead,
    setActiveChannel,
    setActiveConversation,
  ]);

  const membershipEvents = useMemo<MembershipEventsContextValue>(
    () => ({
      subscribe: (listeners) => {
        membershipListenersRef.current.add(listeners);
        return () => {
          membershipListenersRef.current.delete(listeners);
        };
      },
    }),
    [],
  );

  const mentionEvents = useMemo<MentionEventsContextValue>(
    () => ({
      subscribe: (listener) => {
        mentionListenersRef.current.add(listener);
        return () => {
          mentionListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );

  const notificationEvents = useMemo<NotificationEventsContextValue>(
    () => ({
      subscribe: (listeners) => {
        notificationListenersRef.current.add(listeners);
        return () => {
          notificationListenersRef.current.delete(listeners);
        };
      },
    }),
    [],
  );

  return (
    <MembershipEventsContext.Provider value={membershipEvents}>
      <MentionEventsContext.Provider value={mentionEvents}>
        <NotificationEventsContext.Provider value={notificationEvents}>
          <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>
        </NotificationEventsContext.Provider>
      </MentionEventsContext.Provider>
    </MembershipEventsContext.Provider>
  );
}
