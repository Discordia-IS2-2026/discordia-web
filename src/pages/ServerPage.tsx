import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';

import { ChannelView } from '../features/chat/ChannelView';
import { useAppShell } from '../hooks/useAppShell';
import { MessageSearchPanel } from '../components/messaging/MessageSearch';

export function ServerPage() {
  const { serverId, channelId } = useParams();
  const {
    channels,
    servers,
    deniedChannelIds,
    onChannelAccessDenied,
    hasChannelsSnapshot,
    channelsRevision,
    channelsError,
    isChannelsRefreshing,
    reloadChannels,
  } = useAppShell();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const channel = channelId ? channels.find((item) => item.id === channelId) : undefined;

  if (serverId && channelId && deniedChannelIds?.includes(channelId)) {
    return <Navigate to={`/servers/${encodeURIComponent(serverId)}`} replace />;
  }
  if (channelId && hasChannelsSnapshot === false) {
    return (
      <div className="legacy message-empty" role={channelsError ? 'alert' : 'status'}>
        <p>{channelsError ?? 'Cargando los canales disponibles…'}</p>
        {channelsError && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => void reloadChannels?.()}
          >
            Reintentar
          </button>
        )}
      </div>
    );
  }
  if (serverId && channelId && !channel) {
    return <Navigate to={`/servers/${encodeURIComponent(serverId)}`} replace />;
  }

  if (serverId && searchParams.get('search') === 'messages') {
    const text = searchParams.get('q') ?? '';
    return (
      <section className="legacy server-message-search" aria-label="Búsqueda de mensajes">
        <div className="message-search-heading">
          <div>
            <h1>Buscar mensajes</h1>
            <p>En {servers.find((server) => server.id === serverId)?.name ?? 'este servidor'}</p>
          </div>
          <Link to={location.pathname}>Cerrar búsqueda</Link>
        </div>
        {text && <p className="search-query">Resultados para «{text}»</p>}
        <MessageSearchPanel
          key={`${serverId}:${location.key}`}
          serverId={serverId}
          channels={channels}
          initialText={text}
          initialAuthorId={searchParams.get('authorId') ?? ''}
          hideTextInput
          onSearch={(filters) => {
            const next = new URLSearchParams({ search: 'messages' });
            if (filters.q) next.set('q', filters.q);
            if (filters.authorId) next.set('authorId', filters.authorId);
            setSearchParams(next);
          }}
        />
      </section>
    );
  }

  if (channelId) {
    return (
      <ChannelView
        channel={channel}
        channelId={channelId}
        key={`${serverId}:${channelId}`}
        serverId={serverId}
        serverName={servers.find((server) => server.id === serverId)?.name}
        permissionsRevision={channelsRevision}
        permissionsUnavailable={Boolean(channelsError) || isChannelsRefreshing}
        reloadPermissions={reloadChannels}
        onAccessDenied={() => {
          if (serverId) onChannelAccessDenied?.(serverId, channelId);
        }}
      />
    );
  }

  return (
    <div className="legacy server-workspace">
      <div className="channel-view">
        <div className="channel-welcome">
          <div className="channel-welcome-icon" aria-hidden="true">
            #
          </div>
          <h1>Elige un canal</h1>
          <p>Selecciona un canal de la barra lateral para ver y enviar mensajes.</p>
        </div>

        <div className="starter-cards" aria-label="Sugerencias">
          <article>
            <span className="starter-icon" aria-hidden="true">
              ✦
            </span>
            <div>
              <h2>Haz tuyo este espacio</h2>
              <p>Organiza los canales que ayuden a tu comunidad.</p>
            </div>
            <span aria-hidden="true">›</span>
          </article>
          <article>
            <span className="starter-icon" aria-hidden="true">
              #
            </span>
            <div>
              <h2>Inicia una conversación</h2>
              <p>Selecciona un canal para que todos empiecen a hablar.</p>
            </div>
            <span aria-hidden="true">›</span>
          </article>
        </div>

        <div className="channel-spacer" />
        <span className="server-id-hint">Servidor {serverId}</span>
      </div>
    </div>
  );
}
