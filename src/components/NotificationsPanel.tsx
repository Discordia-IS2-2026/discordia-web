import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';

import {
  directMessagesApi,
  formatChannelPlace,
  getUserErrorMessage,
  useAuth,
  useChannelPlaces,
  useOwnershipTransfers,
  useUnread,
  useUnreadOwnershipNotices,
  useUserProfiles,
} from '@discordia/core';
import type { Channel, ChannelPlace, ServerSummary } from '@discordia/core';
import { directPeerId, directPeerName, useDirectPeerProfiles } from '../hooks/useDirectPeers';
import { DirectAvatar } from './DirectAvatar';
import { MentionBadge } from './MentionBadge';
import { NotificationHistory } from './NotificationHistory';
import { unreadMessagesLabel } from './mentionCount';
import { ownershipNotificationPath } from './notificationPath';
import { describeOwnershipNotice, ownershipNoticeDetail } from './ownershipNotice';
import { formatRelativeTime } from './relativeTime';

interface NotificationsPanelProps {
  id: string;
  servers: ServerSummary[];
  /** Canales ya cargados (los del servidor abierto): evita pedirlos de nuevo. */
  channels: Channel[];
  onClose: () => void;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}

type Tab = 'unread' | 'history';

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'unread', label: 'No leídos' },
  { id: 'history', label: 'Historial' },
];

/**
 * Panel de la campana con dos pestañas: "No leídos" (canales, DMs y avisos de
 * transferencia sin leer, con "marcar todo como leído") e "Historial" (menciones,
 * DMs y avisos de transferencia de los últimos días).
 * Cada pestaña se monta al elegirla: el historial se recarga cada vez.
 */
export function NotificationsPanel({ id, servers, channels, onClose }: NotificationsPanelProps) {
  const [tab, setTab] = useState<Tab>('unread');
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  // Patrón de pestañas de WAI-ARIA: flechas, Inicio y Fin mueven el foco y eligen.
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = TABS.findIndex((candidate) => candidate.id === tab);
    const next =
      event.key === 'ArrowRight'
        ? TABS[(index + 1) % TABS.length]
        : event.key === 'ArrowLeft'
          ? TABS[(index - 1 + TABS.length) % TABS.length]
          : event.key === 'Home'
            ? TABS[0]
            : event.key === 'End'
              ? TABS[TABS.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  }

  return (
    <section aria-label="Notificaciones" className="notifications-panel" id={id} role="dialog">
      <div aria-label="Secciones de notificaciones" className="notifications-tabs" role="tablist">
        {TABS.map((candidate) => (
          <button
            aria-controls={`${id}-${candidate.id}`}
            aria-selected={tab === candidate.id}
            className={`notifications-tab${tab === candidate.id ? ' active' : ''}`}
            id={`${id}-${candidate.id}-tab`}
            key={candidate.id}
            onClick={() => setTab(candidate.id)}
            onKeyDown={handleTabKeyDown}
            ref={(element) => {
              tabRefs.current[candidate.id] = element;
            }}
            role="tab"
            tabIndex={tab === candidate.id ? 0 : -1}
            type="button"
          >
            {candidate.label}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`${id}-${tab}-tab`}
        className="notifications-tabpanel"
        id={`${id}-${tab}`}
        role="tabpanel"
      >
        {tab === 'unread' ? (
          <UnreadNotifications channels={channels} onClose={onClose} servers={servers} />
        ) : (
          <NotificationHistory channels={channels} onClose={onClose} servers={servers} />
        )}
      </div>
    </section>
  );
}

/**
 * Avisos de transferencia sin leer, canales sin leer agrupados por servidor y DMs
 * sin leer, con link a cada uno y "marcar todo como leído" (el ack-all limpia todo).
 */
function UnreadNotifications({ servers, channels, onClose }: Omit<NotificationsPanelProps, 'id'>) {
  const { user } = useAuth();
  const { unreadByServer, unreadDirects, markAllRead } = useUnread();
  // Salen de la lista en el acto al pasar a leídos (ack, modal, "marcar todo").
  const { notices: ownershipNotices, isLoading: isLoadingNotices } = useUnreadOwnershipNotices();
  const { markRead: markOwnershipRead } = useOwnershipTransfers();
  const noticeActorIds = useMemo(
    () => ownershipNotices.map((notice) => notice.actorId),
    [ownershipNotices],
  );
  const noticeActors = useUserProfiles(noticeActorIds);
  const [participants, setParticipants] = useState<Record<string, string[]>>({});
  const [isMarking, setIsMarking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nombres de canales de servidores que no están abiertos: uno por servidor.
  const unreadChannels = useMemo(
    () =>
      unreadByServer.flatMap((server) =>
        server.channels.map((channel) => ({
          serverId: server.serverId,
          channelId: channel.channelId,
        })),
      ),
    [unreadByServer],
  );
  const placeOf = useChannelPlaces(unreadChannels, channels);

  // Participantes de las conversaciones sin leer: el read-state solo trae el id.
  const missingConversationIds = unreadDirects
    .filter((direct) => !(direct.conversationId in participants))
    .map((direct) => direct.conversationId)
    .join(',');

  useEffect(() => {
    if (!missingConversationIds) return;
    const controller = new AbortController();
    for (const conversationId of missingConversationIds.split(',')) {
      directMessagesApi
        .getConversation(conversationId, controller.signal)
        .then((conversation) =>
          setParticipants((current) => ({
            ...current,
            [conversationId]: conversation.participantIds,
          })),
        )
        .catch(() => {
          // Sin participantes se muestra un nombre genérico: el link sigue funcionando.
        });
    }
    return () => controller.abort();
  }, [missingConversationIds]);

  const knownConversations = useMemo(
    () => Object.values(participants).map((participantIds) => ({ participantIds })),
    [participants],
  );
  const profiles = useDirectPeerProfiles(knownConversations);

  const serverName = (serverId: string) =>
    servers.find((server) => server.id === serverId)?.name ?? 'Servidor';

  async function handleMarkAll() {
    setIsMarking(true);
    setError(null);
    try {
      await markAllRead();
    } catch (caughtError) {
      setError(getUserErrorMessage(caughtError, 'No se pudo marcar todo como leído.'));
    } finally {
      setIsMarking(false);
    }
  }

  // Mientras llegan los avisos no se muestra "No tienes mensajes sin leer".
  const isEmpty =
    unreadByServer.length === 0 &&
    unreadDirects.length === 0 &&
    ownershipNotices.length === 0 &&
    !isLoadingNotices;

  return (
    <>
      <header className="notifications-panel-header">
        <strong>Mensajes sin leer</strong>
        <button
          className="notifications-mark-all"
          disabled={isEmpty || isMarking}
          onClick={() => void handleMarkAll()}
          type="button"
        >
          Marcar todo como leído
        </button>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {isEmpty ? (
        <p className="notifications-empty">No tienes mensajes sin leer.</p>
      ) : (
        <ul className="notifications-servers">
          {ownershipNotices.length > 0 && (
            <li>
              <span className="notifications-server-name">Transferencias de propiedad</span>
              <ul className="notifications-history-list">
                {ownershipNotices.map((notice) => {
                  const title = describeOwnershipNotice(
                    notice,
                    noticeActors[notice.actorId]?.name,
                    servers.find((server) => server.id === notice.serverId)?.name,
                  );
                  const detail = ownershipNoticeDetail(notice);
                  return (
                    <li key={notice.id}>
                      <Link
                        className="notifications-history-item unread"
                        onClick={() => {
                          void markOwnershipRead();
                          onClose();
                        }}
                        to={ownershipNotificationPath(notice)}
                      >
                        <span
                          aria-label="sin leer"
                          className="notifications-history-dot"
                          role="img"
                        />
                        <span className="notifications-history-text">
                          <span className="notifications-history-title" title={title}>
                            {title}
                          </span>
                          {detail && <span className="notifications-history-server">{detail}</span>}
                        </span>
                        <time
                          dateTime={notice.createdAt}
                          title={new Date(notice.createdAt).toLocaleString('es-AR')}
                        >
                          {formatRelativeTime(notice.createdAt)}
                        </time>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          )}
          {unreadDirects.length > 0 && (
            <li>
              <span className="notifications-server-name">Mensajes directos</span>
              <ul className="notifications-channels">
                {unreadDirects.map((direct) => {
                  const peer = directPeerId(participants[direct.conversationId] ?? [], user?.id);
                  const profile = peer ? profiles[peer] : undefined;
                  return (
                    <li key={direct.conversationId}>
                      <Link
                        className="notifications-channel-link"
                        onClick={onClose}
                        to={`/messages/${direct.conversationId}`}
                      >
                        <DirectAvatar className="notifications-direct-avatar" profile={profile} />
                        <span className="notifications-channel-name">
                          {directPeerName(profile)}
                        </span>
                        <MentionBadge
                          className="notifications-direct-badge"
                          count={direct.unreadCount}
                          label={unreadMessagesLabel}
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          )}
          {unreadByServer.map((server) => (
            <li key={server.serverId}>
              <span className="notifications-server-name">{serverName(server.serverId)}</span>
              <ul className="notifications-channels">
                {server.channels.map((channel) => (
                  <li key={channel.channelId}>
                    <Link
                      className="notifications-channel-link"
                      onClick={onClose}
                      to={`/servers/${server.serverId}/channels/${channel.channelId}`}
                    >
                      {!isThreadPlace(placeOf(channel.channelId)) && (
                        <span aria-hidden="true" className="channel-symbol">
                          #
                        </span>
                      )}
                      <span className="notifications-channel-name">
                        {unreadChannelLabel(placeOf(channel.channelId))}
                      </span>
                      <time dateTime={channel.lastMessageAt}>
                        {formatTime(channel.lastMessageAt)}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const isThreadPlace = (place: ChannelPlace | undefined) =>
  place?.kind === 'thread' || place?.kind === 'unknown-thread';

/** El canal (después del "#"), o "Hilo · #padre" en un hilo, como el historial. */
function unreadChannelLabel(place: ChannelPlace | undefined): string {
  if (place?.kind === 'channel') return place.channelName;
  if (isThreadPlace(place)) return formatChannelPlace(place);
  return 'canal';
}
