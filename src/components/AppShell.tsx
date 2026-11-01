import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useMatch, useNavigate } from 'react-router-dom';

import {
  applyServerUpdate,
  getUserErrorMessage,
  ApiError,
  isServerSuspendedError,
  serverUpdateFrom,
  useServerUpdates,
  useServerOrderRealtime,
  subscribeChannelAccessChanges,
  useServerOrderAccess,
} from '@discordia/core';

import { invitesApi } from '@discordia/core';
import { ownershipTransfersApi } from '@discordia/core';
import { serversApi } from '@discordia/core';
import {
  NotificationSettingsProvider,
  UnreadProvider,
  useAuth,
  useChannelNotifications,
  useMembershipEvents,
  useMentionNotifications,
  useReportNotifications,
  useUnread,
  useServerPermissions,
} from '@discordia/core';
import type { AppShellContextValue } from '../hooks/useAppShell';
import type {
  Category,
  Channel,
  ChannelType,
  ServerMember,
  ServerStatus,
  ServerSummary,
} from '@discordia/core';
import { BanMemberModal } from './BanMemberModal';
import { BansModal } from './BansModal';
import { CreateCategoryModal } from './CreateCategoryModal';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateInviteModal } from './CreateInviteModal';
import { CreateServerModal } from './CreateServerModal';
import { DeleteChannelModal } from './DeleteChannelModal';
import { DeleteServerModal } from './DeleteServerModal';
import { EditChannelModal } from './EditChannelModal';
import type { ChannelSettingsSection } from './ChannelContextMenu';
import { JoinServerModal } from './JoinServerModal';
import { LeaveServerModal } from './LeaveServerModal';
import { MembersSidebar } from './MembersSidebar';
import { MentionToaster } from './MentionToaster';
import { RecoveryCodeNotice } from './RecoveryCodeNotice';
import { ReportModal } from './ReportModal';
import { ReportsModal } from './ReportsModal';
import { ReportToaster } from './ReportToaster';
import { OwnershipTransfersModal } from './OwnershipTransfersModal';
import { PublicProfileModal } from './PublicProfileModal';
import { RequestOwnershipTransferModal } from './RequestOwnershipTransferModal';
import { ServerRail } from './ServerRail';
import { ServerSidebar } from './ServerSidebar';
import { ServerSettingsModal } from './ServerSettingsModal';
import { TopNavigation } from './TopNavigation';
import { CameraGrid } from './voice/CameraGrid';
import { ScreenShareStage } from './voice/ScreenShareStage';
import { VoiceProvider } from '../voice/VoiceProvider';

const NO_DENIED_CHANNELS: string[] = [];

/** Shell autenticado: todo lo de adentro ve los indicadores de no leídos. */
export function AppShell() {
  return (
    <UnreadProvider>
      <NotificationSettingsProvider>
        {/* La voz vive en el AppShell para que el audio siga al navegar entre canales. */}
        <VoiceProvider>
          <AppShellContent />
        </VoiceProvider>
      </NotificationSettingsProvider>
    </UnreadProvider>
  );
}

function AppShellContent() {
  const orderRefresh = useRef<() => void>(() => {});
  const { user } = useAuth();
  const { mentions, dismiss } = useMentionNotifications();
  const { notifications: reportNotifications, dismiss: dismissReportNotification } =
    useReportNotifications();
  const { notifications: channelNotifications, dismiss: dismissChannelNotification } =
    useChannelNotifications();
  const { totalMentionCount } = useUnread();
  const [isServerSettingsOpen, setIsServerSettingsOpen] = useState(false);
  const [serverSettingsSection, setServerSettingsSection] = useState<'general' | 'roles'>(
    'general',
  );
  const [deletingServer, setDeletingServer] = useState<ServerSummary | null>(null);
  const [leavingServer, setLeavingServer] = useState<ServerSummary | null>(null);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const channelLeaveGuard = useRef<() => boolean>(() => true);
  const [channelSettingsSection, setChannelSettingsSection] =
    useState<ChannelSettingsSection>('general');
  const [deletingChannel, setDeletingChannel] = useState<Channel | null>(null);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [isServersLoading, setIsServersLoading] = useState(true);
  const [serversError, setServersError] = useState<string | null>(null);
  // Nombre, ícono y banner editados por cualquier miembro con permisos (server.updated).
  useServerUpdates(setServers);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isCreateCategoryOpen, setIsCreateCategoryOpen] = useState(false);
  const [createChannelCategoryId, setCreateChannelCategoryId] = useState<string | null>(null);
  const [isChannelsLoading, setIsChannelsLoading] = useState(false);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [channelsScope, setChannelsScope] = useState<string | null>(null);
  const [channelsRevision, setChannelsRevision] = useState(0);
  const [isChannelsRefreshing, setIsChannelsRefreshing] = useState(false);
  const snapshotScope = useRef<string | null>(null);
  const acceptedRevision = useRef(0);
  const requestSequence = useRef(0);
  const listRequest = useRef<{
    scope: string;
    controller: AbortController;
    promise: Promise<boolean>;
  } | null>(null);
  const refreshCurrentChannels = useRef<(force?: boolean) => Promise<boolean>>(async () => false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [isMembersSidebarOpen, setIsMembersSidebarOpen] = useState(true);
  const [membersRefreshKey, setMembersRefreshKey] = useState(0);
  const [createChannelType, setCreateChannelType] = useState<ChannelType | null>(null);
  const [inviteTarget, setInviteTarget] = useState<{ id: string; name: string } | null>(null);
  const [transferRecipient, setTransferRecipient] = useState<ServerMember | null>(null);
  const [banningMember, setBanningMember] = useState<ServerMember | null>(null);
  const [profileMember, setProfileMember] = useState<ServerMember | null>(null);
  const [isBansOpen, setIsBansOpen] = useState(false);
  const [reportingMember, setReportingMember] = useState<ServerMember | null>(null);
  // Por servidor: el aviso de un reporte navega al servidor y abre la lista ahí.
  const [reportsServerId, setReportsServerId] = useState<string | null>(null);
  const [membershipNotice, setMembershipNotice] = useState<string | null>(null);
  const [ownershipTransfersScope, setOwnershipTransfersScope] = useState<{
    serverId?: string;
  } | null>(null);
  const serverRoute = useMatch('/servers/:serverId/*');
  const isDirectMessages = Boolean(useMatch('/messages/*'));
  const serverId = serverRoute?.params.serverId;
  const channelRoute = useMatch('/servers/:serverId/channels/:channelId');
  const selectedChannelId = channelRoute?.params.channelId;
  const [deniedChannels, setDeniedChannels] = useState<Record<string, string[]>>({});
  const accessScope = `${user?.id ?? 'anonymous'}:${serverId ?? ''}`;
  const activeScope = useRef(accessScope);
  activeScope.current = accessScope;
  const hasChannelsSnapshot = channelsScope === accessScope;
  const deniedChannelIds = deniedChannels[accessScope] ?? NO_DENIED_CHANNELS;
  const visibleChannels = channels.filter(
    (channel) =>
      hasChannelsSnapshot &&
      channel.serverId === serverId &&
      !deniedChannelIds.includes(channel.id),
  );
  const onChannelAccessDenied = useCallback(
    (deniedServerId: string, deniedChannelId: string) => {
      const key = `${user?.id ?? 'anonymous'}:${deniedServerId}`;
      if (activeScope.current !== key) return;
      setDeniedChannels((current) => ({
        ...current,
        [key]: [...new Set([...(current[key] ?? []), deniedChannelId])],
      }));
      setMembershipNotice('No tenés permiso para ver este canal.');
      void refreshCurrentChannels.current(true);
    },
    [user?.id],
  );
  useEffect(() => {
    setEditingChannel(null);
    setDeletingChannel(null);
  }, [selectedChannelId]);
  useEffect(() => {
    setProfileMember(null);
  }, [serverId]);
  useServerOrderRealtime(serverId, () => orderRefresh.current());
  const navigate = useNavigate();
  useEffect(() => {
    if (
      serverId &&
      selectedChannelId &&
      (deniedChannelIds.includes(selectedChannelId) ||
        (hasChannelsSnapshot &&
          !visibleChannels.some((channel) => channel.id === selectedChannelId)))
    ) {
      navigate(`/servers/${encodeURIComponent(serverId)}`, { replace: true });
    }
  }, [
    serverId,
    selectedChannelId,
    deniedChannelIds,
    hasChannelsSnapshot,
    visibleChannels,
    navigate,
  ]);
  const currentServer = servers.find((server) => server.id === serverId);
  const orderAccess = useServerOrderAccess(serverId, currentServer?.ownerId);
  const channelAuthority = useServerPermissions(serverId);
  const canEditChannels = Boolean(currentServer && currentServer.ownerId === user?.id);
  const canManageChannelPermissions =
    canEditChannels ||
    (!channelAuthority.isLoading &&
      !channelAuthority.error &&
      channelAuthority.permissions?.serverId === serverId &&
      channelAuthority.permissions?.canManage === true);
  // Moderan (vetar, ver y levantar vetos) el owner y quien tenga un rol con
  // ADMINISTRATOR: es el mismo canManage. La jerarquía entre roles la valida
  // discordia-servers al vetar (403 si el objetivo tiene un rol igual o superior).
  const canModerateMembers = canManageChannelPermissions;
  const displayedServer =
    currentServer ??
    (serverId
      ? { name: isServersLoading ? 'Cargando servidor...' : 'Servidor de Discordia' }
      : undefined);

  const loadServers = useCallback(async (signal?: AbortSignal) => {
    setIsServersLoading(true);
    setServersError(null);

    try {
      setServers(await serversApi.list(signal));
    } catch (error) {
      if (signal?.aborted) return;
      setServersError(getUserErrorMessage(error, 'No se pudieron cargar tus servidores.'));
    } finally {
      if (!signal?.aborted) setIsServersLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadServers(controller.signal);
    return () => controller.abort();
  }, [loadServers]);

  // La suspensión no quita la membresía: el servidor sigue en la lista, marcado.
  const setServerStatus = useCallback((id: string, status: ServerStatus) => {
    setServers((current) =>
      current.map((server) => (server.id === id ? { ...server, status } : server)),
    );
  }, []);

  // Respaldo si el aviso del socket no llegó: un 403 "server is suspended" de servers
  // lo confirma. Se sale directo, sin depender de que /servers/me ya haya cargado.
  const leaveSuspendedServer = useCallback(
    (id: string) => {
      setServerStatus(id, 'suspended');
      setMembershipNotice('Este servidor está suspendido por el staff de Discordia.');
      navigate('/app', { replace: true });
    },
    [navigate, setServerStatus],
  );

  const loadChannels = useCallback(
    (selectedServerId: string, signal?: AbortSignal, force = false): Promise<boolean> => {
      const scope = `${user?.id ?? 'anonymous'}:${selectedServerId}`;
      if (signal?.aborted || activeScope.current !== scope) return Promise.resolve(false);
      if (
        !force &&
        listRequest.current?.scope === scope &&
        !listRequest.current.controller.signal.aborted
      )
        return listRequest.current.promise;
      listRequest.current?.controller.abort();
      const controller = new AbortController();
      const revision = ++requestSequence.current;
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const current = () =>
        !controller.signal.aborted &&
        activeScope.current === scope &&
        requestSequence.current === revision;
      // Callers awaiting a coalesced read follow its replacement, rather than
      // reporting a spurious network error after a newer snapshot succeeded.
      const replacementResult = (): boolean | Promise<boolean> => {
        if (activeScope.current !== scope) return false;
        const replacement = listRequest.current;
        if (replacement?.scope === scope && replacement.controller !== controller)
          return replacement.promise;
        return snapshotScope.current === scope && acceptedRevision.current > revision;
      };
      setIsChannelsLoading(snapshotScope.current !== scope);
      setIsChannelsRefreshing(true);
      setChannelsError(null);
      const promise = (async () => {
        try {
          const [loadedChannels, loadedCategories] = await Promise.all([
            serversApi.listChannels(selectedServerId, controller.signal),
            serversApi.listCategories(selectedServerId, controller.signal),
          ]);
          if (!current()) return replacementResult();
          setChannels(loadedChannels);
          setCategories(loadedCategories);
          snapshotScope.current = scope;
          acceptedRevision.current = revision;
          setChannelsScope(scope);
          setChannelsRevision(revision);
          setDeniedChannels((previous) => ({ ...previous, [scope]: [] }));
          return true;
        } catch (error) {
          if (!current()) return replacementResult();
          if (isServerSuspendedError(error)) {
            leaveSuspendedServer(selectedServerId);
            return false;
          }
          if (error instanceof ApiError && [403, 404].includes(error.status)) {
            // An explicit server access denial is not a transient network failure.
            snapshotScope.current = null;
            setChannelsScope(null);
            setChannels([]);
            setCategories([]);
            setMembershipNotice('Ya no tenés acceso a este servidor.');
            navigate('/app', { replace: true });
          }
          setChannelsError(
            getUserErrorMessage(error, 'No se pudieron cargar los canales y las categorías.'),
          );
          return false;
        } finally {
          signal?.removeEventListener('abort', abort);
          if (current()) {
            setIsChannelsLoading(false);
            setIsChannelsRefreshing(false);
            listRequest.current = null;
          }
        }
      })();
      listRequest.current = { scope, controller, promise };
      return promise;
    },
    [leaveSuspendedServer, user?.id, navigate],
  );
  refreshCurrentChannels.current = (force = false) =>
    serverId ? loadChannels(serverId, undefined, force) : Promise.resolve(false);

  // Nadie puede estar adentro de un servidor suspendido (también si se llega por URL).
  const isCurrentServerSuspended = currentServer?.status === 'suspended';
  useEffect(() => {
    if (!isCurrentServerSuspended || !currentServer) return;
    setMembershipNotice(`${currentServer.name} está suspendido por el staff de Discordia.`);
    navigate('/app', { replace: true });
  }, [currentServer, isCurrentServerSuspended, navigate]);

  useEffect(() => {
    setEditingChannel(null);
    setIsServerSettingsOpen(false);
    setDeletingServer(null);
    setLeavingServer(null);
    setDeletingChannel(null);
    setInviteTarget(null);
    setTransferRecipient(null);
    setBanningMember(null);
    setIsBansOpen(false);
    setReportingMember(null);
    setReportsServerId((current) => (current === serverId ? current : null));
    setOwnershipTransfersScope(null);
    setIsCreateCategoryOpen(false);
    setCreateChannelType(null);
    setCreateChannelCategoryId(null);
    if (!serverId) {
      snapshotScope.current = null;
      setChannelsScope(null);
      setChannels([]);
      setCategories([]);
      setChannelsError(null);
      setIsChannelsLoading(false);
      setIsChannelsRefreshing(false);
      return;
    }

    const controller = new AbortController();
    void loadChannels(serverId, controller.signal);
    return () => controller.abort();
  }, [loadChannels, serverId]);

  // Observe order changes made by another member, including Mobile clients.
  // Keep the existing list visible and abort requests when switching servers.
  useEffect(() => {
    if (!serverId) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadChannels(serverId);
    };
    orderRefresh.current = refresh;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (listRequest.current?.scope === accessScope) listRequest.current.controller.abort();
      orderRefresh.current = () => {};
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadChannels, serverId, accessScope]);

  useEffect(() => {
    if (!serverId || !user?.id) return;
    return subscribeChannelAccessChanges(serverId, user.id, () => {
      void loadChannels(serverId, undefined, true);
    });
  }, [serverId, user?.id, loadChannels]);

  useEffect(() => {
    if (!currentServer || !isMembersSidebarOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMembersSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [currentServer, isMembersSidebarOpen]);

  // Avisos en vivo del socket de notificaciones: sin refrescar la página.
  useMembershipEvents({
    onRevoked: (event) => {
      const revokedServer = servers.find((server) => server.id === event.serverId);
      setServers((current) => current.filter((server) => server.id !== event.serverId));
      if (event.reason === 'BANNED') {
        setMembershipNotice(
          revokedServer
            ? `Fuiste vetado de ${revokedServer.name}.`
            : 'Fuiste vetado de un servidor.',
        );
      }
      if (event.serverId === serverId) navigate('/app', { replace: true });
    },
    // Si estaba adentro, el efecto de isCurrentServerSuspended lo saca con el aviso.
    onServerSuspended: (event) => setServerStatus(event.serverId, 'suspended'),
    onServerReactivated: (event) => {
      const reactivated = servers.find((server) => server.id === event.serverId);
      setServerStatus(event.serverId, 'active');
      if (reactivated) setMembershipNotice(`${reactivated.name} volvió a estar disponible.`);
    },
    // Lo borró el staff (o el owner desde otra sesión). Si el owner lo borró desde
    // acá, ya no está en la lista cuando llega el evento y no se muestra el aviso.
    onServerDeleted: (event) => {
      const deleted = servers.find((server) => server.id === event.serverId);
      setServers((current) => current.filter((server) => server.id !== event.serverId));
      if (deleted) setMembershipNotice(`${deleted.name} fue eliminado.`);
      if (event.serverId === serverId) navigate('/app', { replace: true });
    },
    onMemberAdded: (event) => {
      if (event.serverId !== serverId) return;
      setMembersRefreshKey((current) => current + 1);
    },
    onMemberRemoved: (event) => {
      // El propio usuario lo resuelve onRevoked.
      if (event.userId === user?.id || event.serverId !== serverId) return;
      setMembersRefreshKey((current) => current + 1);
    },
  });

  const shellContext: AppShellContextValue = {
    servers,
    channels: visibleChannels,
    deniedChannelIds,
    onChannelAccessDenied,
    hasChannelsSnapshot,
    channelsRevision,
    channelsError,
    isChannelsRefreshing,
    reloadChannels: (afterDenial = false) => refreshCurrentChannels.current(afterDenial),
    isServersLoading,
    serversError,
    openCreateServer: () => setIsCreateModalOpen(true),
    openJoinServer: () => setIsJoinModalOpen(true),
    reloadServers: () => loadServers(),
  };

  return (
    <div
      className={`app-shell${!isDirectMessages && currentServer && isMembersSidebarOpen ? ' members-panel-open' : ''}${isDirectMessages ? ' direct-messages-mode' : ''}`}
    >
      <ServerRail
        error={serversError}
        isLoading={isServersLoading}
        onCreateServer={() => setIsCreateModalOpen(true)}
        onRetry={() => void loadServers()}
        servers={servers}
      />
      {!isDirectMessages && (
        <ServerSidebar
          key={`channels:${serverId ?? 'home'}`}
          categories={hasChannelsSnapshot ? categories : []}
          channels={visibleChannels}
          error={channelsError}
          isLoading={isChannelsLoading}
          onCreateChannel={(type, categoryId) => {
            setCreateChannelType(type);
            setCreateChannelCategoryId(categoryId);
          }}
          onCreateCategory={
            currentServer?.ownerId === user?.id ? () => setIsCreateCategoryOpen(true) : undefined
          }
          onEditChannel={
            canEditChannels || canManageChannelPermissions
              ? (channel, section = 'general') => {
                  if (channel.serverId !== serverId) return;
                  if (editingChannel && !channelLeaveGuard.current()) return;
                  setChannelSettingsSection(section);
                  setEditingChannel(channel);
                }
              : undefined
          }
          canEditChannels={canEditChannels}
          onMoveChannel={
            orderAccess.canReorder
              ? async (movedChannel, categoryId, position) => {
                  if (movedChannel.serverId !== serverId) return;
                  if (!(await orderAccess.verify()))
                    throw new Error('Ya no tenés permisos para reordenar.');
                  await serversApi.updateChannel(movedChannel.serverId, movedChannel.id, {
                    categoryId,
                    position,
                  });
                  await loadChannels(movedChannel.serverId, undefined, true);
                }
              : undefined
          }
          onMoveCategory={
            orderAccess.canReorder
              ? async (category, position) => {
                  if (category.serverId !== serverId) return;
                  if (!(await orderAccess.verify()))
                    throw new Error('Ya no tenés permisos para reordenar.');
                  await serversApi.reorderCategory(category.serverId, category.id, position);
                  await loadChannels(category.serverId, undefined, true);
                }
              : undefined
          }
          onInvitePeople={
            serverId
              ? () =>
                  setInviteTarget({
                    id: serverId,
                    name: displayedServer?.name ?? 'Servidor de Discordia',
                  })
              : undefined
          }
          onRetry={() => serverId && void loadChannels(serverId)}
          server={displayedServer}
          onOpenSettings={
            currentServer
              ? () => {
                  setServerSettingsSection('general');
                  setIsServerSettingsOpen(true);
                }
              : undefined
          }
          onOpenRoles={
            currentServer
              ? () => {
                  setServerSettingsSection('roles');
                  setIsServerSettingsOpen(true);
                }
              : undefined
          }
          serverId={serverId}
        />
      )}
      <TopNavigation
        channels={visibleChannels}
        isMembersOpen={isMembersSidebarOpen}
        mentionCount={totalMentionCount}
        onOpenOwnershipTransfers={() => setOwnershipTransfersScope({})}
        onToggleMembers={
          currentServer ? () => setIsMembersSidebarOpen((current) => !current) : undefined
        }
        serverName={displayedServer?.name}
        servers={servers}
      />
      <main className="app-content">
        <CameraGrid />
        <RecoveryCodeNotice />
        {membershipNotice && (
          <div className="membership-notice" role="status">
            <span>{membershipNotice}</span>
            <button
              aria-label="Cerrar aviso"
              onClick={() => setMembershipNotice(null)}
              type="button"
            >
              ×
            </button>
          </div>
        )}
        <Outlet context={shellContext} />
      </main>
      {/* Flotante y fuera de <main>: se sigue viendo al navegar entre canales. */}
      <ScreenShareStage />
      {!isDirectMessages && currentServer && (
        <MembersSidebar
          key={`members:${currentServer.id}`}
          currentUserId={user?.id}
          onOpenDirectMessage={(member) => navigate(`/messages/new/${member.userId}`)}
          onOpenProfile={setProfileMember}
          isOpen={isMembersSidebarOpen}
          onClose={() => setIsMembersSidebarOpen(false)}
          onTransferOwnership={
            currentServer.ownerId === user?.id ? setTransferRecipient : undefined
          }
          onBanMember={canModerateMembers ? setBanningMember : undefined}
          onReportMember={setReportingMember}
          refreshKey={membersRefreshKey}
          server={currentServer}
        />
      )}

      {profileMember && (
        <PublicProfileModal
          key={profileMember.userId}
          onClose={() => setProfileMember(null)}
          onSendDirectMessage={(userId) => {
            setProfileMember(null);
            navigate(`/messages/new/${userId}`);
          }}
          userId={profileMember.userId}
        />
      )}

      {isServerSettingsOpen && currentServer && (
        <ServerSettingsModal
          key={currentServer.id}
          initialSection={serverSettingsSection}
          isOwner={currentServer.ownerId === user?.id}
          onServerSaved={(saved) =>
            setServers((current) => applyServerUpdate(current, serverUpdateFrom(saved)))
          }
          server={currentServer}
          onClose={() => setIsServerSettingsOpen(false)}
          onDelete={
            currentServer.ownerId === user?.id ? () => setDeletingServer(currentServer) : undefined
          }
          onLeave={
            currentServer.ownerId !== user?.id ? () => setLeavingServer(currentServer) : undefined
          }
          onOpenBans={
            canModerateMembers
              ? () => {
                  setIsServerSettingsOpen(false);
                  setIsBansOpen(true);
                }
              : undefined
          }
          onOpenReports={
            canModerateMembers
              ? () => {
                  setIsServerSettingsOpen(false);
                  setReportsServerId(currentServer.id);
                }
              : undefined
          }
          onOpenOwnershipTransfers={() => {
            setIsServerSettingsOpen(false);
            setOwnershipTransfersScope({ serverId: currentServer.id });
          }}
        />
      )}

      {reportsServerId && currentServer?.id === reportsServerId && canModerateMembers && (
        <ReportsModal
          channelNames={Object.fromEntries(channels.map((channel) => [channel.id, channel.name]))}
          onClose={() => setReportsServerId(null)}
          server={currentServer}
        />
      )}

      {reportingMember && currentServer && (
        <ReportModal
          onClose={() => setReportingMember(null)}
          serverId={currentServer.id}
          serverName={currentServer.name}
          target={{
            targetType: 'USER',
            userId: reportingMember.userId,
          }}
        />
      )}

      {isBansOpen && currentServer && canModerateMembers && (
        <BansModal server={currentServer} onClose={() => setIsBansOpen(false)} />
      )}

      {transferRecipient && currentServer && currentServer.ownerId === user?.id && (
        <RequestOwnershipTransferModal
          recipient={transferRecipient}
          server={currentServer}
          onClose={() => setTransferRecipient(null)}
          onRequest={() => ownershipTransfersApi.create(currentServer.id, transferRecipient.userId)}
          onRefreshMembers={() => {
            setTransferRecipient(null);
            setMembersRefreshKey((current) => current + 1);
          }}
          onRequested={() => {
            setTransferRecipient(null);
            setOwnershipTransfersScope({ serverId: currentServer.id });
          }}
        />
      )}

      {banningMember && currentServer && canModerateMembers && (
        <BanMemberModal
          member={banningMember}
          server={currentServer}
          onClose={() => setBanningMember(null)}
          onBan={(reason) => serversApi.banMember(currentServer.id, banningMember.userId, reason)}
          onBanned={() => {
            setBanningMember(null);
            setMembersRefreshKey((current) => current + 1);
          }}
        />
      )}

      {ownershipTransfersScope && user && (
        <OwnershipTransfersModal
          currentUserId={user.id}
          serverId={ownershipTransfersScope.serverId}
          servers={servers}
          onClose={() => setOwnershipTransfersScope(null)}
          onOwnershipChanged={() => loadServers()}
        />
      )}

      {leavingServer && leavingServer.id === serverId && leavingServer.ownerId !== user?.id && (
        <LeaveServerModal
          server={leavingServer}
          onClose={() => setLeavingServer(null)}
          onLeave={() => serversApi.leave(leavingServer.id)}
          onLeft={() => {
            setServers((current) => current.filter((server) => server.id !== leavingServer.id));
            setChannels([]);
            setCategories([]);
            setInviteTarget(null);
            setLeavingServer(null);
            setIsServerSettingsOpen(false);
            navigate('/app', { replace: true });
          }}
        />
      )}

      {deletingServer && deletingServer.id === serverId && deletingServer.ownerId === user?.id && (
        <DeleteServerModal
          server={deletingServer}
          onClose={() => setDeletingServer(null)}
          onDelete={(name) => serversApi.delete(deletingServer.id, name)}
          onDeleted={() => {
            setServers((current) => current.filter((server) => server.id !== deletingServer.id));
            setChannels([]);
            setCategories([]);
            setDeletingServer(null);
            setIsServerSettingsOpen(false);
            navigate('/app', { replace: true });
          }}
        />
      )}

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
          canEditGeneral={canEditChannels}
          canEditPermissions={canManageChannelPermissions}
          leaveGuard={channelLeaveGuard}
          initialSection={channelSettingsSection}
          categories={categories}
          onClose={() => setEditingChannel(null)}
          onDelete={() => {
            setDeletingChannel(editingChannel);
            setEditingChannel(null);
          }}
          onSave={(input) =>
            serversApi.updateChannel(editingChannel.serverId, editingChannel.id, input)
          }
          onSaved={(updatedChannel, keepOpen) => {
            setChannels((currentChannels) =>
              currentChannels.map((channel) => {
                if (channel.serverId !== updatedChannel.serverId) return channel;
                if (channel.id === updatedChannel.id) return { ...channel, ...updatedChannel };
                if (
                  editingChannel.categoryId !== updatedChannel.categoryId &&
                  channel.categoryId === editingChannel.categoryId &&
                  channel.position > editingChannel.position
                ) {
                  return { ...channel, position: channel.position - 1 };
                }
                return channel;
              }),
            );
            setEditingChannel((current) =>
              current?.id === updatedChannel.id ? (keepOpen ? updatedChannel : null) : current,
            );
            void loadChannels(updatedChannel.serverId, undefined, true);
          }}
        />
      )}

      {deletingChannel && deletingChannel.serverId === serverId && (
        <DeleteChannelModal
          key={deletingChannel.id}
          channel={deletingChannel}
          onClose={() => {
            setChannelSettingsSection('general');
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
            void loadChannels(deletingChannel.serverId, undefined, true);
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

      {isCreateCategoryOpen && serverId && (
        <CreateCategoryModal
          onClose={() => setIsCreateCategoryOpen(false)}
          onCreate={(input) => serversApi.createCategory(serverId, input)}
          onCreated={(category) => {
            setCategories((current) =>
              [...current, category].sort(
                (first, second) =>
                  first.position - second.position || first.id.localeCompare(second.id),
              ),
            );
            setIsCreateCategoryOpen(false);
          }}
        />
      )}

      {createChannelType && serverId && (
        <CreateChannelModal
          categoryId={createChannelCategoryId}
          onClose={() => setCreateChannelType(null)}
          onCreate={(input) => serversApi.createChannel(serverId, input)}
          onCreated={(channel) => {
            void loadChannels(channel.serverId, undefined, true);
            setCreateChannelType(null);
          }}
          type={createChannelType}
        />
      )}

      <ReportToaster
        notifications={reportNotifications}
        onDismiss={dismissReportNotification}
        onOpen={(notification) => {
          setReportsServerId(notification.serverId);
          if (notification.serverId !== serverId) {
            navigate(`/servers/${encodeURIComponent(notification.serverId)}`);
          }
        }}
        servers={servers}
      />

      <MentionToaster
        mentions={mentions}
        onDismiss={dismiss}
        messages={channelNotifications}
        onDismissMessage={dismissChannelNotification}
      />
    </div>
  );
}
