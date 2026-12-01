import { useCallback, useMemo, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';

import { defaultServerChannel, getUserErrorMessage, serversApi } from '@discordia/core';
import type { Message, ThreadChannel } from '@discordia/core';

import { ChannelView } from '../features/chat/ChannelView';
import type { ChannelSystemEvent, MessageThreadLink } from '../features/chat/systemEvents';
import { ThreadListModal } from '../features/threads/ThreadListModal';
import { ThreadPanel } from '../features/threads/ThreadPanel';
import { ThreadRedirect } from '../features/threads/ThreadRedirect';
import { useChannelThreads } from '../features/threads/useChannelThreads';
import { useAppShell } from '../hooks/useAppShell';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Spinner } from '../ui/Spinner';

export function ServerPage() {
  // `tab`: administración del servidor (/servers/:id/settings/:tab), que se dibuja
  // sobre esta página sin canal: ahí no se abre el canal predeterminado.
  const { serverId, channelId, tab: settingsTab } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const messageId = searchParams.get('messageId') ?? undefined;
  const threadId = searchParams.get('thread') ?? undefined;
  // Mensaje del hilo al que hacer scroll (notificaciones). Aparte de messageId, que
  // es del canal: si no, uno de la búsqueda del canal terminaría en el hilo.
  const threadMessageId = searchParams.get('threadMessage') ?? undefined;
  const {
    channels,
    categories = [],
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
  const {
    threads,
    isLoading: threadsLoading,
    error: threadsError,
    reload: reloadThreads,
    upsert: upsertThread,
  } = useChannelThreads(
    serverId,
    channel?.type === 'TEXT' ? channelId : undefined,
    channelsRevision,
  );
  const [isThreadListOpen, setIsThreadListOpen] = useState(false);
  const [threadActionError, setThreadActionError] = useState<string | null>(null);
  const [isCreatingThread, setIsCreatingThread] = useState(false);
  const thread = threadId ? threads.find((item) => item.id === threadId) : undefined;
  const activeThreadCount = threads.filter((item) => !item.archived).length;

  const openThread = useCallback(
    (id: string) => {
      const next = new URLSearchParams(searchParams);
      next.set('thread', id);
      next.delete('threadMessage');
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  // "X inició un hilo: nombre. Ver todos los hilos." en el canal padre, y la
  // tarjeta del hilo debajo del mensaje del que nació.
  const threadEvents = useMemo<ChannelSystemEvent[]>(
    () =>
      threads.map((item) => ({
        id: `thread-created:${item.id}`,
        kind: 'thread-created',
        createdAt: item.createdAt,
        actorId: item.ownerId,
        threadName: item.name,
        onOpenThread: () => openThread(item.id),
        onOpenThreads: () => setIsThreadListOpen(true),
      })),
    [openThread, threads],
  );
  const messageThreads = useMemo(() => {
    const links: Record<string, MessageThreadLink> = {};
    for (const item of threads)
      if (item.sourceMessageId)
        links[item.sourceMessageId] = {
          id: item.id,
          name: item.name,
          archived: item.archived,
          resolved: item.resolved,
          onOpen: () => openThread(item.id),
        };
    return links;
  }, [openThread, threads]);

  const closeThread = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('thread');
    next.delete('threadMessage');
    setSearchParams(next);
  };

  const createThreadFromMessage = async (message: Message) => {
    if (!serverId || !channelId) return;
    setIsCreatingThread(true);
    setThreadActionError(null);
    try {
      // Como en Discord, arranca con un nombre genérico que después se renombra.
      const created = await serversApi.createThread(serverId, channelId, {
        name: 'Nuevo hilo',
        sourceMessageId: message.messageId,
      });
      upsertThread(created);
      openThread(created.id);
    } catch (caught) {
      setThreadActionError(getUserErrorMessage(caught, 'No se pudo crear el hilo.'));
    } finally {
      setIsCreatingThread(false);
    }
  };

  const handleThreadUpdated = (updated: ThreadChannel) => {
    upsertThread(updated);
    if (updated.archived) closeThread();
  };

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
    // Un hilo no está en la lista de canales (notificaciones, búsqueda, medios):
    // se abre su canal padre con el hilo. Si no es un hilo, al servidor como siempre.
    return (
      <ThreadRedirect
        channelId={channelId}
        messageId={threadMessageId ?? messageId}
        serverId={serverId}
      />
    );
  }

  if (channelId) {
    return (
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {threadActionError && (
            <div
              className="flex shrink-0 items-center justify-between gap-3 border-b border-danger-400/15 bg-danger-500/5 px-4 py-2 text-xs text-danger-300"
              role="alert"
            >
              <span>{threadActionError}</span>
              <button
                className="font-semibold underline"
                onClick={() => setThreadActionError(null)}
                type="button"
              >
                Descartar
              </button>
            </div>
          )}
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
            onCreateThread={
              channel?.type === 'TEXT' && !isCreatingThread ? createThreadFromMessage : undefined
            }
            threadCount={activeThreadCount}
            systemEvents={channel?.type === 'TEXT' ? threadEvents : undefined}
            messageThreads={channel?.type === 'TEXT' ? messageThreads : undefined}
            onOpenThreads={channel?.type === 'TEXT' ? () => setIsThreadListOpen(true) : undefined}
            onAccessDenied={() => {
              if (serverId) onChannelAccessDenied?.(serverId, channelId);
            }}
            // Cita de un mensaje que no está cargado: se abre el canal alrededor de él.
            onOpenMessage={(id) => {
              const next = new URLSearchParams(searchParams);
              next.set('messageId', id);
              setSearchParams(next);
            }}
          />
        </div>

        {threadId && thread && serverId && channel && (
          <ThreadPanel
            initialMessageId={threadMessageId}
            onClose={closeThread}
            onUpdated={handleThreadUpdated}
            parentChannel={channel}
            serverId={serverId}
            serverName={servers.find((server) => server.id === serverId)?.name}
            thread={thread}
          />
        )}
        {threadId && !thread && (
          <aside className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 border-white/10 bg-surface p-6 text-center text-sm text-fg-subtle md:static md:z-auto md:w-[380px] md:shrink-0 md:border-l">
            {threadsLoading ? (
              <p className="flex items-center gap-2">
                <Spinner /> Cargando el hilo…
              </p>
            ) : (
              <>
                <p>{threadsError ?? 'Ese hilo ya no existe o no tenés acceso.'}</p>
                <div className="flex gap-2">
                  <Button onClick={() => void reloadThreads()} size="sm" variant="secondary">
                    Reintentar
                  </Button>
                  <Button onClick={closeThread} size="sm" variant="secondary">
                    Cerrar
                  </Button>
                </div>
              </>
            )}
          </aside>
        )}

        {isThreadListOpen && channel && (
          <ThreadListModal
            channelName={channel.name}
            error={threadsError}
            isLoading={threadsLoading}
            onClose={() => setIsThreadListOpen(false)}
            onRetry={() => void reloadThreads()}
            onSelect={(selected) => {
              setIsThreadListOpen(false);
              openThread(selected.id);
            }}
            threads={threads}
          />
        )}
      </div>
    );
  }

  // Al entrar al servidor se abre #general o, si no existe, el primer canal de
  // texto del listado. Se conserva el query (p. ej. ?search=messages).
  const landingChannel =
    serverId && !settingsTab && hasChannelsSnapshot
      ? defaultServerChannel(channels, categories)
      : undefined;
  if (serverId && landingChannel) {
    return (
      <Navigate
        replace
        to={{
          pathname: `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(landingChannel.id)}`,
          search: searchParams.toString() ? `?${searchParams.toString()}` : '',
        }}
      />
    );
  }

  if (serverId && !hasChannelsSnapshot && !channelsError) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-sm text-fg-subtle">
        <Spinner /> Cargando canales…
      </div>
    );
  }

  // Servidor sin canales de texto: el sidebar (o su panel en móvil) tiene los canales.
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
