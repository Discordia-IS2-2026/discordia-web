import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useMatch, useNavigate } from 'react-router-dom';

import {
  applyServerUpdate,
  invitesApi,
  NotificationSettingsProvider,
  ownershipTransfersApi,
  serversApi,
  serverUpdateFrom,
  UnreadProvider,
  useAuth,
  useChannelNotifications,
  useMembershipEvents,
  useMentionNotifications,
  useReportNotifications,
  useServerOrderAccess,
  useServerPermissions,
  useUnread,
} from '@discordia/core';
import type { AppShellContextValue } from '../hooks/useAppShell';
import { ToastProvider } from '../state/ToastProvider';
import { useToast } from '../state/ToastContext';
import { UiProvider } from '../state/UiProvider';
import { useUi } from '../state/UiContext';
import { findModal } from '../state/uiState';
import { useServerChannels } from '../state/useServerChannels';
import { useServerList } from '../state/useServerList';
import { BanMemberModal } from './BanMemberModal';
import { BansModal } from './BansModal';
import { CreateCategoryModal } from './CreateCategoryModal';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateInviteModal } from './CreateInviteModal';
import { CreateServerModal } from './CreateServerModal';
import { DeleteChannelModal } from './DeleteChannelModal';
import { DeleteServerModal } from './DeleteServerModal';
import { EditChannelModal } from './EditChannelModal';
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

/** Los avisos de membresía no se apilan: uno nuevo reemplaza al anterior. */
const MEMBERSHIP_NOTICE = 'membership';

/** Shell autenticado: todo lo de adentro ve los indicadores de no leídos. */
export function AppShell() {
  return (
    <UnreadProvider>
      <NotificationSettingsProvider>
        {/* La voz vive en el AppShell para que el audio siga al navegar entre canales. */}
        <VoiceProvider>
          <UiProvider>
            <ToastProvider>
              <AppShellContent />
            </ToastProvider>
          </UiProvider>
        </VoiceProvider>
      </NotificationSettingsProvider>
    </UnreadProvider>
  );
}

function AppShellContent() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { state: ui, dispatch } = useUi();
  const toast = useToast();
  const { mentions, dismiss } = useMentionNotifications();
  const { notifications: reportNotifications, dismiss: dismissReportNotification } =
    useReportNotifications();
  const { notifications: channelNotifications, dismiss: dismissChannelNotification } =
    useChannelNotifications();
  const { totalMentionCount } = useUnread();
  const channelLeaveGuard = useRef<() => boolean>(() => true);
  // Fuerza a la lista de miembros a recargar tras vetos y altas/bajas en vivo.
  const [membersRefreshKey, setMembersRefreshKey] = useState(0);
  const forceMembersRefresh = useCallback(() => setMembersRefreshKey((key) => key + 1), []);

  const serverRoute = useMatch('/servers/:serverId/*');
  const isDirectMessages = Boolean(useMatch('/messages/*'));
  const serverId = serverRoute?.params.serverId;
  const channelRoute = useMatch('/servers/:serverId/channels/:channelId');
  const selectedChannelId = channelRoute?.params.channelId;

  const notify = useCallback(
    (message: string) => toast.show(message, { duration: null, key: MEMBERSHIP_NOTICE }),
    [toast],
  );
  const serverList = useServerList();
  const { servers, setServers, setServerStatus, removeServer } = serverList;

  // Respaldo si el aviso del socket no llegó: un 403 "server is suspended" de servers
  // lo confirma. Se sale directo, sin depender de que /servers/me ya haya cargado.
  const leaveSuspendedServer = useCallback(
    (id: string) => {
      setServerStatus(id, 'suspended');
      notify('Este servidor está suspendido por el staff de Discordia.');
      navigate('/app', { replace: true });
    },
    [navigate, notify, setServerStatus],
  );

  const channelData = useServerChannels({
    serverId,
    userId: user?.id,
    onSuspended: leaveSuspendedServer,
    onAccessLost: () => {
      notify('Ya no tenés acceso a este servidor.');
      navigate('/app', { replace: true });
    },
    onChannelDenied: () => notify('No tenés permiso para ver este canal.'),
  });
  const {
    channels: visibleChannels,
    deniedChannelIds,
    hasSnapshot: hasChannelsSnapshot,
    load: loadChannels,
  } = channelData;

  useEffect(() => {
    dispatch({ type: 'channelChanged' });
  }, [dispatch, selectedChannelId]);
  useEffect(() => {
    dispatch({ type: 'serverChanged', serverId });
  }, [dispatch, serverId]);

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
  const isOwner = Boolean(currentServer && currentServer.ownerId === user?.id);
  const orderAccess = useServerOrderAccess(serverId, currentServer?.ownerId);
  const channelAuthority = useServerPermissions(serverId);
  const canEditChannels = isOwner;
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
      ? { name: serverList.isLoading ? 'Cargando servidor...' : 'Servidor de Discordia' }
      : undefined);

  // Nadie puede estar adentro de un servidor suspendido (también si se llega por URL).
  const isCurrentServerSuspended = currentServer?.status === 'suspended';
  useEffect(() => {
    if (!isCurrentServerSuspended || !currentServer) return;
    notify(`${currentServer.name} está suspendido por el staff de Discordia.`);
    navigate('/app', { replace: true });
  }, [currentServer, isCurrentServerSuspended, navigate, notify]);

  const isMembersOpen = ui.isMembersOpen;
  useEffect(() => {
    if (!currentServer || !isMembersOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch({ type: 'setMembersOpen', open: false });
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [currentServer, isMembersOpen, dispatch]);

  // Avisos en vivo del socket de notificaciones: sin refrescar la página.
  useMembershipEvents({
    onRevoked: (event) => {
      const revokedServer = servers.find((server) => server.id === event.serverId);
      removeServer(event.serverId);
      if (event.reason === 'BANNED') {
        notify(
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
      if (reactivated) notify(`${reactivated.name} volvió a estar disponible.`);
    },
    // Lo borró el staff (o el owner desde otra sesión). Si el owner lo borró desde
    // acá, ya no está en la lista cuando llega el evento y no se muestra el aviso.
    onServerDeleted: (event) => {
      const deleted = servers.find((server) => server.id === event.serverId);
      removeServer(event.serverId);
      if (deleted) notify(`${deleted.name} fue eliminado.`);
      if (event.serverId === serverId) navigate('/app', { replace: true });
    },
    onMemberAdded: (event) => {
      if (event.serverId !== serverId) return;
      forceMembersRefresh();
    },
    onMemberRemoved: (event) => {
      // El propio usuario lo resuelve onRevoked.
      if (event.userId === user?.id || event.serverId !== serverId) return;
      forceMembersRefresh();
    },
  });

  const leaveCurrentServer = (id: string) => {
    removeServer(id);
    channelData.clear();
    dispatch({ type: 'closeAll' });
    navigate('/app', { replace: true });
  };

  const shellContext: AppShellContextValue = {
    servers,
    channels: visibleChannels,
    deniedChannelIds,
    onChannelAccessDenied: channelData.onChannelAccessDenied,
    hasChannelsSnapshot,
    channelsRevision: channelData.revision,
    channelsError: channelData.error,
    isChannelsRefreshing: channelData.isRefreshing,
    reloadChannels: (afterDenial = false) => channelData.refresh(afterDenial),
    isServersLoading: serverList.isLoading,
    serversError: serverList.error,
    openCreateServer: () => dispatch({ type: 'open', modal: { type: 'createServer' } }),
    openJoinServer: () => dispatch({ type: 'open', modal: { type: 'joinServer' } }),
    reloadServers: () => serverList.reload(),
  };

  const profile = findModal(ui, 'profile');
  const serverSettings = findModal(ui, 'serverSettings');
  const reports = findModal(ui, 'reports');
  const reportMember = findModal(ui, 'reportMember');
  const bans = findModal(ui, 'bans');
  const transfer = findModal(ui, 'transferOwnership');
  const banMember = findModal(ui, 'banMember');
  const ownershipTransfers = findModal(ui, 'ownershipTransfers');
  const leaveServer = findModal(ui, 'leaveServer');
  const deleteServer = findModal(ui, 'deleteServer');
  const createServer = findModal(ui, 'createServer');
  const editChannel = findModal(ui, 'editChannel');
  const deleteChannel = findModal(ui, 'deleteChannel');
  const invite = findModal(ui, 'invite');
  const joinServer = findModal(ui, 'joinServer');
  const createCategory = findModal(ui, 'createCategory');
  const createChannel = findModal(ui, 'createChannel');
  const closeModal = () => dispatch({ type: 'close' });

  return (
    <div
      className={`app-shell${!isDirectMessages && currentServer && isMembersOpen ? ' members-panel-open' : ''}${isDirectMessages ? ' direct-messages-mode' : ''}`}
    >
      <ServerRail
        error={serverList.error}
        isLoading={serverList.isLoading}
        onCreateServer={shellContext.openCreateServer}
        onRetry={() => void serverList.reload()}
        servers={servers}
      />
      {!isDirectMessages && (
        <ServerSidebar
          key={`channels:${serverId ?? 'home'}`}
          categories={channelData.categories}
          channels={visibleChannels}
          error={channelData.error}
          isLoading={channelData.isLoading}
          onCreateChannel={(channelType, categoryId) =>
            dispatch({ type: 'open', modal: { type: 'createChannel', channelType, categoryId } })
          }
          onCreateCategory={
            isOwner
              ? () => dispatch({ type: 'open', modal: { type: 'createCategory' } })
              : undefined
          }
          onEditChannel={
            canEditChannels || canManageChannelPermissions
              ? (channel, section = 'general') => {
                  if (channel.serverId !== serverId) return;
                  if (editChannel && !channelLeaveGuard.current()) return;
                  dispatch({ type: 'open', modal: { type: 'editChannel', channel, section } });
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
                  dispatch({
                    type: 'open',
                    modal: {
                      type: 'invite',
                      serverId,
                      serverName: displayedServer?.name ?? 'Servidor de Discordia',
                    },
                  })
              : undefined
          }
          onRetry={() => serverId && void loadChannels(serverId)}
          server={displayedServer}
          onOpenSettings={
            currentServer
              ? () =>
                  dispatch({ type: 'open', modal: { type: 'serverSettings', section: 'general' } })
              : undefined
          }
          onOpenRoles={
            currentServer
              ? () =>
                  dispatch({ type: 'open', modal: { type: 'serverSettings', section: 'roles' } })
              : undefined
          }
          serverId={serverId}
        />
      )}
      <TopNavigation
        channels={visibleChannels}
        isMembersOpen={isMembersOpen}
        mentionCount={totalMentionCount}
        onOpenOwnershipTransfers={() =>
          dispatch({ type: 'open', modal: { type: 'ownershipTransfers' } })
        }
        onToggleMembers={currentServer ? () => dispatch({ type: 'toggleMembers' }) : undefined}
        serverName={displayedServer?.name}
        servers={servers}
      />
      <main className="app-content">
        <CameraGrid />
        <RecoveryCodeNotice />
        <Outlet context={shellContext} />
      </main>
      {/* Flotante y fuera de <main>: se sigue viendo al navegar entre canales. */}
      <ScreenShareStage />
      {!isDirectMessages && currentServer && (
        <MembersSidebar
          key={`members:${currentServer.id}`}
          currentUserId={user?.id}
          onOpenDirectMessage={(member) => navigate(`/messages/new/${member.userId}`)}
          onOpenProfile={(member) => dispatch({ type: 'open', modal: { type: 'profile', member } })}
          isOpen={isMembersOpen}
          onClose={() => dispatch({ type: 'setMembersOpen', open: false })}
          onTransferOwnership={
            isOwner
              ? (recipient) =>
                  dispatch({ type: 'open', modal: { type: 'transferOwnership', recipient } })
              : undefined
          }
          onBanMember={
            canModerateMembers
              ? (member) => dispatch({ type: 'open', modal: { type: 'banMember', member } })
              : undefined
          }
          onReportMember={(member) =>
            dispatch({ type: 'open', modal: { type: 'reportMember', member } })
          }
          refreshKey={membersRefreshKey}
          server={currentServer}
        />
      )}

      {profile && (
        <PublicProfileModal
          key={profile.member.userId}
          onClose={() => dispatch({ type: 'closeType', modal: 'profile' })}
          onSendDirectMessage={(userId) => {
            dispatch({ type: 'closeType', modal: 'profile' });
            navigate(`/messages/new/${userId}`);
          }}
          userId={profile.member.userId}
        />
      )}

      {serverSettings && currentServer && (
        <ServerSettingsModal
          key={currentServer.id}
          initialSection={serverSettings.section}
          isOwner={isOwner}
          onServerSaved={(saved) =>
            setServers((current) => applyServerUpdate(current, serverUpdateFrom(saved)))
          }
          server={currentServer}
          onClose={() => dispatch({ type: 'closeType', modal: 'serverSettings' })}
          onDelete={
            isOwner
              ? () =>
                  dispatch({ type: 'push', modal: { type: 'deleteServer', server: currentServer } })
              : undefined
          }
          onLeave={
            !isOwner
              ? () =>
                  dispatch({ type: 'push', modal: { type: 'leaveServer', server: currentServer } })
              : undefined
          }
          onOpenBans={
            canModerateMembers
              ? () => dispatch({ type: 'open', modal: { type: 'bans' } })
              : undefined
          }
          onOpenReports={
            canModerateMembers
              ? () =>
                  dispatch({ type: 'open', modal: { type: 'reports', serverId: currentServer.id } })
              : undefined
          }
          onOpenOwnershipTransfers={() =>
            dispatch({
              type: 'open',
              modal: { type: 'ownershipTransfers', serverId: currentServer.id },
            })
          }
        />
      )}

      {reports && currentServer?.id === reports.serverId && canModerateMembers && (
        <ReportsModal
          channelNames={Object.fromEntries(
            channelData.allChannels.map((channel) => [channel.id, channel.name]),
          )}
          onClose={() => dispatch({ type: 'closeType', modal: 'reports' })}
          server={currentServer}
        />
      )}

      {reportMember && currentServer && (
        <ReportModal
          onClose={() => dispatch({ type: 'closeType', modal: 'reportMember' })}
          serverId={currentServer.id}
          serverName={currentServer.name}
          target={{
            targetType: 'USER',
            userId: reportMember.member.userId,
          }}
        />
      )}

      {bans && currentServer && canModerateMembers && (
        <BansModal
          server={currentServer}
          onClose={() => dispatch({ type: 'closeType', modal: 'bans' })}
        />
      )}

      {transfer && currentServer && isOwner && (
        <RequestOwnershipTransferModal
          recipient={transfer.recipient}
          server={currentServer}
          onClose={() => dispatch({ type: 'closeType', modal: 'transferOwnership' })}
          onRequest={() =>
            ownershipTransfersApi.create(currentServer.id, transfer.recipient.userId)
          }
          onRefreshMembers={() => {
            dispatch({ type: 'closeType', modal: 'transferOwnership' });
            forceMembersRefresh();
          }}
          onRequested={() =>
            dispatch({
              type: 'open',
              modal: { type: 'ownershipTransfers', serverId: currentServer.id },
            })
          }
        />
      )}

      {banMember && currentServer && canModerateMembers && (
        <BanMemberModal
          member={banMember.member}
          server={currentServer}
          onClose={() => dispatch({ type: 'closeType', modal: 'banMember' })}
          onBan={(reason) =>
            serversApi.banMember(currentServer.id, banMember.member.userId, reason)
          }
          onBanned={() => {
            dispatch({ type: 'closeType', modal: 'banMember' });
            forceMembersRefresh();
          }}
        />
      )}

      {ownershipTransfers && user && (
        <OwnershipTransfersModal
          currentUserId={user.id}
          serverId={ownershipTransfers.serverId}
          servers={servers}
          onClose={() => dispatch({ type: 'closeType', modal: 'ownershipTransfers' })}
          onOwnershipChanged={() => serverList.reload()}
        />
      )}

      {leaveServer &&
        leaveServer.server.id === serverId &&
        leaveServer.server.ownerId !== user?.id && (
          <LeaveServerModal
            server={leaveServer.server}
            onClose={closeModal}
            onLeave={() => serversApi.leave(leaveServer.server.id)}
            onLeft={() => leaveCurrentServer(leaveServer.server.id)}
          />
        )}

      {deleteServer &&
        deleteServer.server.id === serverId &&
        deleteServer.server.ownerId === user?.id && (
          <DeleteServerModal
            server={deleteServer.server}
            onClose={closeModal}
            onDelete={(name) => serversApi.delete(deleteServer.server.id, name)}
            onDeleted={() => leaveCurrentServer(deleteServer.server.id)}
          />
        )}

      {createServer && (
        <CreateServerModal
          onClose={() => dispatch({ type: 'closeType', modal: 'createServer' })}
          onCreate={(name) => serversApi.create({ name })}
          onCreated={(server) => {
            setServers((currentServers) => [
              ...currentServers.filter((existing) => existing.id !== server.id),
              server,
            ]);
            dispatch({ type: 'closeType', modal: 'createServer' });
            navigate(`/servers/${server.id}`);
          }}
        />
      )}

      {editChannel && editChannel.channel.serverId === serverId && (
        <EditChannelModal
          key={editChannel.channel.id}
          channel={editChannel.channel}
          canEditGeneral={canEditChannels}
          canEditPermissions={canManageChannelPermissions}
          leaveGuard={channelLeaveGuard}
          initialSection={editChannel.section}
          categories={channelData.rawCategories}
          onClose={() => dispatch({ type: 'closeType', modal: 'editChannel' })}
          onDelete={() =>
            dispatch({
              type: 'open',
              modal: { type: 'deleteChannel', channel: editChannel.channel },
            })
          }
          onSave={(input) =>
            serversApi.updateChannel(editChannel.channel.serverId, editChannel.channel.id, input)
          }
          onSaved={(updatedChannel, keepOpen) => {
            const editing = editChannel.channel;
            channelData.setChannels((currentChannels) =>
              currentChannels.map((channel) => {
                if (channel.serverId !== updatedChannel.serverId) return channel;
                if (channel.id === updatedChannel.id) return { ...channel, ...updatedChannel };
                if (
                  editing.categoryId !== updatedChannel.categoryId &&
                  channel.categoryId === editing.categoryId &&
                  channel.position > editing.position
                ) {
                  return { ...channel, position: channel.position - 1 };
                }
                return channel;
              }),
            );
            if (editing.id === updatedChannel.id) {
              dispatch(
                keepOpen
                  ? {
                      type: 'update',
                      modal: { ...editChannel, channel: updatedChannel },
                    }
                  : { type: 'closeType', modal: 'editChannel' },
              );
            }
            void loadChannels(updatedChannel.serverId, undefined, true);
          }}
        />
      )}

      {deleteChannel && deleteChannel.channel.serverId === serverId && (
        <DeleteChannelModal
          key={deleteChannel.channel.id}
          channel={deleteChannel.channel}
          onClose={() =>
            dispatch({
              type: 'open',
              modal: { type: 'editChannel', channel: deleteChannel.channel, section: 'general' },
            })
          }
          onDelete={() =>
            serversApi.deleteChannel(deleteChannel.channel.serverId, deleteChannel.channel.id)
          }
          onDeleted={() => {
            const deleted = deleteChannel.channel;
            channelData.setChannels((currentChannels) =>
              currentChannels
                .filter(
                  (channel) => channel.id !== deleted.id || channel.serverId !== deleted.serverId,
                )
                .map((channel) =>
                  channel.serverId === deleted.serverId &&
                  channel.categoryId === deleted.categoryId &&
                  channel.position > deleted.position
                    ? { ...channel, position: channel.position - 1 }
                    : channel,
                ),
            );
            dispatch({ type: 'closeType', modal: 'deleteChannel' });
            void loadChannels(deleted.serverId, undefined, true);
          }}
        />
      )}

      {invite && invite.serverId === serverId && (
        <CreateInviteModal
          onClose={() => dispatch({ type: 'closeType', modal: 'invite' })}
          onCreate={() => invitesApi.create(invite.serverId)}
          serverName={invite.serverName}
        />
      )}

      {joinServer && (
        <JoinServerModal
          onClose={() => dispatch({ type: 'closeType', modal: 'joinServer' })}
          onContinue={(code) => {
            dispatch({ type: 'closeType', modal: 'joinServer' });
            navigate(`/invite/${encodeURIComponent(code)}`);
          }}
        />
      )}

      {createCategory && serverId && (
        <CreateCategoryModal
          onClose={() => dispatch({ type: 'closeType', modal: 'createCategory' })}
          onCreate={(input) => serversApi.createCategory(serverId, input)}
          onCreated={(category) => {
            channelData.setCategories((current) =>
              [...current, category].sort(
                (first, second) =>
                  first.position - second.position || first.id.localeCompare(second.id),
              ),
            );
            dispatch({ type: 'closeType', modal: 'createCategory' });
          }}
        />
      )}

      {createChannel && serverId && (
        <CreateChannelModal
          categoryId={createChannel.categoryId}
          onClose={() => dispatch({ type: 'closeType', modal: 'createChannel' })}
          onCreate={(input) => serversApi.createChannel(serverId, input)}
          onCreated={(channel) => {
            void loadChannels(channel.serverId, undefined, true);
            dispatch({ type: 'closeType', modal: 'createChannel' });
          }}
          type={createChannel.channelType}
        />
      )}

      <ReportToaster
        notifications={reportNotifications}
        onDismiss={dismissReportNotification}
        onOpen={(notification) => {
          dispatch({ type: 'open', modal: { type: 'reports', serverId: notification.serverId } });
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
