import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';

import {
  formatChannelPlace,
  NOTIFICATION_HISTORY_ALL_TYPES,
  useChannelPlaces,
  useNotificationHistory,
  useOwnershipTransfers,
  useUserProfiles,
} from '@discordia/core';
import type {
  AnyNotificationHistoryItem,
  Channel,
  ChannelPlace,
  OwnershipHistoryItem,
  ServerSummary,
} from '@discordia/core';
import { notificationPath, ownershipNotificationPath } from './notificationPath';
import { formatRelativeTime } from './relativeTime';

interface NotificationHistoryProps {
  servers: ServerSummary[];
  /** Canales ya cargados (los del servidor abierto): evita pedirlos de nuevo. */
  channels: Channel[];
  onClose: () => void;
}

/** Rutas reales del front: src/routes/AppRoutes.tsx. */
const itemPath = (item: AnyNotificationHistoryItem, place: ChannelPlace | undefined): string =>
  item.type === 'mention'
    ? notificationPath(item.serverId, item.channelId, item.messageId, place)
    : item.type === 'ownership'
      ? ownershipNotificationPath(item)
      : `/messages/${item.conversationId}`;

/** Estado de una solicitud ya resuelta (no se ofrece aceptarla). */
const RESOLVED_LABEL: Record<OwnershipHistoryItem['status'], string | null> = {
  PENDING: null,
  ACCEPTED: 'Aceptada',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
};

/** Nombre de quien aparece en el ítem: autor, remitente o el otro usuario de la transferencia. */
const actorOf = (item: AnyNotificationHistoryItem): string =>
  item.type === 'mention' ? item.authorId : item.type === 'dm' ? item.senderId : item.actorId;

/**
 * Pestaña "Historial" del panel de la campana: menciones, DMs y avisos de
 * transferencia de propiedad de los últimos 30 días. El backend no manda nombres:
 * autores, remitentes y dueños salen de los perfiles públicos, canales y servidores
 * de lo que el front ya tiene.
 */
export function NotificationHistory({ servers, channels, onClose }: NotificationHistoryProps) {
  const { items, isLoading, isLoadingMore, error, hasMore, hasLoaded, refresh, loadMore, retry } =
    useNotificationHistory<AnyNotificationHistoryItem>({ types: NOTIFICATION_HISTORY_ALL_TYPES });
  const { markRead: markOwnershipRead } = useOwnershipTransfers();

  // Se monta al abrir la pestaña: cada vez que se abre, primera página fresca.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const userIds = useMemo(() => items.map(actorOf), [items]);
  const profiles = useUserProfiles(userIds);
  const mentionChannels = useMemo(
    () => items.flatMap((item) => (item.type === 'mention' ? [item] : [])),
    [items],
  );
  // Nombre del canal o, en un hilo, "Hilo · #padre" (los hilos no están en la lista).
  const placeOf = useChannelPlaces(mentionChannels, channels);
  const serverName = (serverId: string) =>
    servers.find((server) => server.id === serverId)?.name ?? 'Servidor';

  const describe = (item: AnyNotificationHistoryItem): string => {
    if (item.type === 'mention') {
      const author = profiles[item.authorId]?.name ?? 'Alguien';
      return `${author} te mencionó en ${formatChannelPlace(placeOf(item.channelId))}`;
    }
    if (item.type === 'ownership') {
      const actor = profiles[item.actorId]?.name ?? 'Alguien';
      const server = servers.find((candidate) => candidate.id === item.serverId)?.name;
      const target = server ?? 'un servidor';
      if (item.kind === 'request') return `${actor} te pidió que aceptes la propiedad de ${target}`;
      const verb = item.kind === 'accepted' ? 'aceptó' : 'rechazó';
      return `${actor} ${verb} la transferencia de ${server ?? 'tu servidor'}`;
    }
    return `${profiles[item.senderId]?.name ?? 'Alguien'} te mandó un mensaje directo`;
  };

  /** Segunda línea: el servidor de una mención; el estado de una solicitud. */
  const detail = (item: AnyNotificationHistoryItem): string | null => {
    if (item.type === 'mention') return serverName(item.serverId);
    if (item.type === 'ownership' && item.kind === 'request')
      return RESOLVED_LABEL[item.status] ?? 'Pendiente';
    return null;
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
                onClick={() => {
                  if (item.type === 'ownership') void markOwnershipRead();
                  onClose();
                }}
                to={itemPath(item, item.type === 'mention' ? placeOf(item.channelId) : undefined)}
              >
                {!item.read && (
                  <span aria-label="sin leer" className="notifications-history-dot" role="img" />
                )}
                <span className="notifications-history-text">
                  <span className="notifications-history-title" title={describe(item)}>
                    {describe(item)}
                  </span>
                  {detail(item) && (
                    <span className="notifications-history-server">{detail(item)}</span>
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
