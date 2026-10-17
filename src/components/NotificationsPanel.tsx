import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { getUserErrorMessage, serversApi, useUnread } from '@discordia/core';
import type { Channel, ServerSummary } from '@discordia/core';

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

/** Canales sin leer agrupados por servidor, con link a cada uno y "marcar todo como leído". */
export function NotificationsPanel({ id, servers, channels, onClose }: NotificationsPanelProps) {
  const { unreadByServer, markAllRead } = useUnread();
  const [channelNames, setChannelNames] = useState<Record<string, string>>({});
  const [isMarking, setIsMarking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const knownNames: Record<string, string> = { ...channelNames };
  for (const channel of channels) knownNames[channel.id] = channel.name;

  // Nombres de canales de servidores que no están abiertos: uno por servidor.
  const missingServerIds = unreadByServer
    .filter((server) => server.channels.some((channel) => !(channel.channelId in knownNames)))
    .map((server) => server.serverId)
    .join(',');

  useEffect(() => {
    if (!missingServerIds) return;
    const controller = new AbortController();
    for (const serverId of missingServerIds.split(',')) {
      serversApi
        .listChannels(serverId, controller.signal)
        .then((loaded) =>
          setChannelNames((current) => {
            const next = { ...current };
            for (const channel of loaded) next[channel.id] = channel.name;
            return next;
          }),
        )
        .catch(() => {
          // Sin el nombre se muestra un genérico: el link sigue funcionando.
        });
    }
    return () => controller.abort();
  }, [missingServerIds]);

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

  const isEmpty = unreadByServer.length === 0;

  return (
    <section aria-label="Mensajes sin leer" className="notifications-panel" id={id} role="dialog">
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
                      <span aria-hidden="true" className="channel-symbol">
                        #
                      </span>
                      <span className="notifications-channel-name">
                        {knownNames[channel.channelId] ?? 'canal'}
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
    </section>
  );
}
