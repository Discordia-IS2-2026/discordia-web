import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';

import {
  formatChannelPlace,
  useChannelPlaces,
  useNotificationHistory,
  useUserProfiles,
} from '@discordia/core';
import type {
  Channel,
  ChannelPlace,
  NotificationHistoryItem,
  ServerSummary,
} from '@discordia/core';
import { notificationPath } from './notificationPath';
import { formatRelativeTime } from './relativeTime';

interface NotificationHistoryProps {
  servers: ServerSummary[];
  /** Canales ya cargados (los del servidor abierto): evita pedirlos de nuevo. */
  channels: Channel[];
  onClose: () => void;
}

/** Rutas reales del front: src/routes/AppRoutes.tsx. */
const itemPath = (item: NotificationHistoryItem, place: ChannelPlace | undefined): string =>
  item.type === 'mention'
    ? notificationPath(item.serverId, item.channelId, item.messageId, place)
    : `/messages/${item.conversationId}`;

/**
 * Pestaña "Historial" del panel de la campana: menciones y DMs de los últimos 30
 * días. El backend no manda nombres: autores y remitentes salen de los perfiles
 * públicos, canales y servidores de lo que el front ya tiene.
 */
export function NotificationHistory({ servers, channels, onClose }: NotificationHistoryProps) {
  const { items, isLoading, isLoadingMore, error, hasMore, hasLoaded, refresh, loadMore, retry } =
    useNotificationHistory();

  // Se monta al abrir la pestaña: cada vez que se abre, primera página fresca.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const userIds = useMemo(
    () => items.map((item) => (item.type === 'mention' ? item.authorId : item.senderId)),
    [items],
  );
  const profiles = useUserProfiles(userIds);
  const mentionChannels = useMemo(
    () => items.flatMap((item) => (item.type === 'mention' ? [item] : [])),
    [items],
  );
  // Nombre del canal o, en un hilo, "Hilo · #padre" (los hilos no están en la lista).
  const placeOf = useChannelPlaces(mentionChannels, channels);
  const serverName = (serverId: string) =>
    servers.find((server) => server.id === serverId)?.name ?? 'Servidor';

  const describe = (item: NotificationHistoryItem): string => {
    if (item.type === 'mention') {
      const author = profiles[item.authorId]?.name ?? 'Alguien';
      return `${author} te mencionó en ${formatChannelPlace(placeOf(item.channelId))}`;
    }
    return `${profiles[item.senderId]?.name ?? 'Alguien'} te mandó un mensaje directo`;
  };

  const isEmpty = hasLoaded && !isLoading && !error && items.length === 0;

  return (
    <div className="notifications-history">
      {isLoading && items.length === 0 && (
        <p className="notifications-empty" role="status">
          Cargando historial…
        </p>
      )}

      {error && (
        <div className="notifications-history-error" role="alert">
          <p className="form-error">{error}</p>
          <button className="notifications-history-retry" onClick={retry} type="button">
            Reintentar
          </button>
        </div>
      )}

      {isEmpty && (
        <p className="notifications-empty">No tenés notificaciones de los últimos 30 días.</p>
      )}

      {items.length > 0 && (
        <ul className="notifications-history-list">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                className={`notifications-history-item${item.read ? '' : ' unread'}`}
                onClick={onClose}
                to={itemPath(item, item.type === 'mention' ? placeOf(item.channelId) : undefined)}
              >
                {!item.read && (
                  <span aria-label="sin leer" className="notifications-history-dot" role="img" />
                )}
                <span className="notifications-history-text">
                  <span className="notifications-history-title" title={describe(item)}>
                    {describe(item)}
                  </span>
                  {item.type === 'mention' && (
                    <span className="notifications-history-server">
                      {serverName(item.serverId)}
                    </span>
                  )}
                </span>
                <time
                  dateTime={item.createdAt}
                  title={new Date(item.createdAt).toLocaleString('es-AR')}
                >
                  {formatRelativeTime(item.createdAt)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {hasMore && (
        <button
          className="notifications-history-more"
          disabled={isLoadingMore}
          onClick={loadMore}
          type="button"
        >
          {isLoadingMore ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </div>
  );
}
