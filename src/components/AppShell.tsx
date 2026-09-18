import { useCallback, useEffect, useState } from 'react';
import { Outlet, useMatch, useNavigate } from 'react-router-dom';

import { invitesApi } from '../api/invites';
import { serversApi } from '../api/servers';
import { useAuth } from '../hooks/useAuth';
import type { AppShellContextValue } from '../hooks/useAppShell';
import type { Channel, ChannelType, ServerSummary } from '../types/server';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateInviteModal } from './CreateInviteModal';
import { CreateServerModal } from './CreateServerModal';
import { DeleteChannelModal } from './DeleteChannelModal';
import { EditChannelModal } from './EditChannelModal';
import { JoinServerModal } from './JoinServerModal';
import { ServerRail } from './ServerRail';
import { ServerSidebar } from './ServerSidebar';
import { TopNavigation } from './TopNavigation';

export function AppShell() {
  const { user } = useAuth();
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState<Channel | null>(null);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [isServersLoading, setIsServersLoading] = useState(true);
  const [serversError, setServersError] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [isChannelsLoading, setIsChannelsLoading] = useState(false);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [createChannelType, setCreateChannelType] = useState<ChannelType | null>(null);
  const [inviteTarget, setInviteTarget] = useState<{ id: string; name: string } | null>(null);
  const serverRoute = useMatch('/servers/:serverId');
  const serverId = serverRoute?.params.serverId;
  const navigate = useNavigate();
  const currentServer = servers.find((server) => server.id === serverId);
  const displayedServer =
    currentServer ??
    (serverId ? { name: isServersLoading ? 'Loading server...' : 'Discordia Server' } : undefined);

  const loadServers = useCallback(async (signal?: AbortSignal) => {
    setIsServersLoading(true);
    setServersError(null);

    try {
      setServers(await serversApi.list(signal));
    } catch (error) {
      if (signal?.aborted) return;
      setServersError(error instanceof Error ? error.message : 'Could not load your servers.');
    } finally {
      if (!signal?.aborted) setIsServersLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadServers(controller.signal);
    return () => controller.abort();
  }, [loadServers]);

  const loadChannels = useCallback(async (selectedServerId: string, signal?: AbortSignal) => {
    setIsChannelsLoading(true);
    setChannelsError(null);
    setChannels([]);

    try {
      setChannels(await serversApi.listChannels(selectedServerId, signal));
    } catch (error) {
      if (signal?.aborted) return;
      setChannels([]);
      setChannelsError(error instanceof Error ? error.message : 'Could not load server channels.');
    } finally {
      if (!signal?.aborted) setIsChannelsLoading(false);
    }
  }, []);

  useEffect(() => {
    setEditingChannel(null);
    setDeletingChannel(null);
    setInviteTarget(null);
    if (!serverId) {
      setChannels([]);
      setChannelsError(null);
      setIsChannelsLoading(false);
      return;
    }

    const controller = new AbortController();
    void loadChannels(serverId, controller.signal);
    return () => controller.abort();
  }, [loadChannels, serverId]);

  const shellContext: AppShellContextValue = {
    servers,
    isServersLoading,
    serversError,
    openCreateServer: () => setIsCreateModalOpen(true),
    openJoinServer: () => setIsJoinModalOpen(true),
    reloadServers: () => loadServers(),
  };

  return (
    <div className="app-shell">
      <ServerRail
        error={serversError}
        isLoading={isServersLoading}
        onCreateServer={() => setIsCreateModalOpen(true)}
        onRetry={() => void loadServers()}
        servers={servers}
      />
      <ServerSidebar
        channels={channels}
        error={channelsError}
        isLoading={isChannelsLoading}
        onCreateChannel={setCreateChannelType}
        onEditChannel={currentServer?.ownerId === user?.id ? setEditingChannel : undefined}
        onInvitePeople={
          serverId
            ? () =>
                setInviteTarget({
                  id: serverId,
                  name: displayedServer?.name ?? 'Discordia Server',
                })
            : undefined
        }
        onRetry={() => serverId && void loadChannels(serverId)}
        server={displayedServer}
      />
      <TopNavigation serverName={displayedServer?.name} />
      <main className="app-content">
        <Outlet context={shellContext} />
      </main>

      {isCreateModalOpen && (
        <CreateServerModal
          onClose={() => setIsCreateModalOpen(false)}
          onCreate={(name) => serversApi.create({ name })}
          onCreated={(server) => {
            setServers((currentServers) => [
              ...currentServers.filter((currentServer) => currentServer.id !== server.id),
              server,
            ]);
            setIsCreateModalOpen(false);
            navigate(`/servers/${server.id}`);
          }}
        />
      )}

      {editingChannel && editingChannel.serverId === serverId && (
        <EditChannelModal
          key={editingChannel.id}
          channel={editingChannel}
          onClose={() => setEditingChannel(null)}
          onDelete={() => {
            setDeletingChannel(editingChannel);
            setEditingChannel(null);
          }}
          onSave={(input) =>
            serversApi.updateChannel(editingChannel.serverId, editingChannel.id, input)
          }
          onSaved={(updatedChannel) => {
            setChannels((currentChannels) =>
              currentChannels.map((channel) =>
                channel.id === updatedChannel.id && channel.serverId === updatedChannel.serverId
                  ? updatedChannel
                  : channel,
              ),
            );
            setEditingChannel((current) => (current?.id === updatedChannel.id ? null : current));
          }}
        />
      )}

      {deletingChannel && deletingChannel.serverId === serverId && (
        <DeleteChannelModal
          key={deletingChannel.id}
          channel={deletingChannel}
          onClose={() => {
            setEditingChannel(deletingChannel);
            setDeletingChannel(null);
          }}
          onDelete={() => serversApi.deleteChannel(deletingChannel.serverId, deletingChannel.id)}
          onDeleted={() => {
            setChannels((currentChannels) =>
              currentChannels
                .filter(
                  (channel) =>
                    channel.id !== deletingChannel.id ||
                    channel.serverId !== deletingChannel.serverId,
                )
                .map((channel) =>
                  channel.serverId === deletingChannel.serverId &&
                  channel.categoryId === deletingChannel.categoryId &&
                  channel.position > deletingChannel.position
                    ? { ...channel, position: channel.position - 1 }
                    : channel,
                ),
            );
            setDeletingChannel((current) => (current?.id === deletingChannel.id ? null : current));
          }}
        />
      )}

      {inviteTarget && inviteTarget.id === serverId && (
        <CreateInviteModal
          onClose={() => setInviteTarget(null)}
          onCreate={() => invitesApi.create(inviteTarget.id)}
          serverName={inviteTarget.name}
        />
      )}

      {isJoinModalOpen && (
        <JoinServerModal
          onClose={() => setIsJoinModalOpen(false)}
          onContinue={(code) => {
            setIsJoinModalOpen(false);
            navigate(`/invite/${encodeURIComponent(code)}`);
          }}
        />
      )}

      {createChannelType && serverId && (
        <CreateChannelModal
          onClose={() => setCreateChannelType(null)}
          onCreate={(input) => serversApi.createChannel(serverId, input)}
          onCreated={(channel) => {
            setChannels((currentChannels) =>
              [
                ...currentChannels.filter((currentChannel) => currentChannel.id !== channel.id),
                channel,
              ].sort(
                (first, second) =>
                  first.position - second.position || first.id.localeCompare(second.id),
              ),
            );
            setChannelsError(null);
            setCreateChannelType(null);
          }}
          type={createChannelType}
        />
      )}
    </div>
  );
}
