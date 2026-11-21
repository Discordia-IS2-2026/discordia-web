import { Navigate, useParams, useSearchParams } from 'react-router-dom';

import { ChannelView } from '../features/chat/ChannelView';
import { useAppShell } from '../hooks/useAppShell';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Spinner } from '../ui/Spinner';

export function ServerPage() {
  const { serverId, channelId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const messageId = searchParams.get('messageId') ?? undefined;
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
  const channel = channelId ? channels.find((item) => item.id === channelId) : undefined;

  if (serverId && channelId && deniedChannelIds?.includes(channelId)) {
    return <Navigate to={`/servers/${encodeURIComponent(serverId)}`} replace />;
  }
  if (channelId && hasChannelsSnapshot === false) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm text-fg-subtle"
        role={channelsError ? 'alert' : 'status'}
      >
        <p className="flex items-center gap-2">
          {!channelsError && <Spinner />}
          {channelsError ?? 'Cargando los canales disponibles…'}
        </p>
        {channelsError && (
          <Button onClick={() => void reloadChannels?.()} size="sm" variant="secondary">
            Reintentar
          </Button>
        )}
      </div>
    );
  }
  if (serverId && channelId && !channel) {
    return <Navigate to={`/servers/${encodeURIComponent(serverId)}`} replace />;
  }

  if (channelId) {
    return (
      <ChannelView
        channel={channel}
        channelId={channelId}
        initialMessageId={messageId}
        key={`${serverId}:${channelId}:${messageId ?? ''}`}
        serverId={serverId}
        serverName={servers.find((server) => server.id === serverId)?.name}
        permissionsRevision={channelsRevision}
        permissionsUnavailable={Boolean(channelsError) || isChannelsRefreshing}
        reloadPermissions={reloadChannels}
        onAccessDenied={() => {
          if (serverId) onChannelAccessDenied?.(serverId, channelId);
        }}
        // Cita de un mensaje que no está cargado: se abre el canal alrededor de él.
        onOpenMessage={(id) => setSearchParams({ messageId: id })}
      />
    );
  }

  // Servidor sin canal elegido: el sidebar (o su panel en móvil) tiene los canales.
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <EmptyState
        description="Elegí un canal de la barra lateral para ver y enviar mensajes."
        icon="hash"
        title="Elegí un canal"
      />
    </div>
  );
}
