import { useCallback, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import {
  Navigate,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';

import {
  applyServerUpdate,
  FriendsProvider,
  getStoredSession,
  invitesApi,
  musicApi,
  NotificationSettingsProvider,
  OwnershipTransfersProvider,
  serversApi,
  serverUpdateFrom,
  SoundPreferencesProvider,
  UnreadProvider,
  useAuth,
  useChannelNotifications,
  useMembershipEvents,
  useMentionNotifications,
  useReportNotifications,
  useServerOrderAccess,
  useServerPermissions,
  useThreadLookup,
  useUnread,
} from '@discordia/core';
import type { ServerSummary } from '@discordia/core';
import { AdminPanel } from '../features/admin/AdminPanel';
import { adminPath, defaultAdminTab, isAdminTab } from '../features/admin/adminTabs';
import { AppHeader } from '../features/layout/AppHeader';
import { headerFor } from '../features/layout/headerFor';
import { ServerRail } from '../features/layout/ServerRail';
import { ChannelSidebar } from '../features/layout/sidebar/ChannelSidebar';
import { MemberList } from '../features/members/MemberList';
import { MemberProfileModal } from '../features/profile/MemberProfileModal';
import { ProfileModal } from '../features/profile/ProfileModal';
import { PremiumModal } from '../features/premium/PremiumModal';
import { PremiumProvider } from '../features/premium/PremiumProvider';
import { VoiceStatusCard } from '../features/voice/VoiceStatusBar';
import { ServerDirectoryContext } from '../state/ServerDirectoryContext';
import {
  BanMemberDialog,
  KickMemberDialog,
  LiftMemberTimeoutDialog,
  TimeoutMemberDialog,
  TransferOwnershipDialog,
} from '../features/admin/MemberModerationDialogs';
import { SearchPanelSlot } from '../features/search/SearchPanelSlot';
import { isServerMediaKind } from '../features/media/mediaTabs';
import { MediaPanelSlot } from '../features/media/MediaPanelSlot';
import { useMediaQuery } from '../ui/useMediaQuery';
import type { AdminTab } from '../features/admin/adminTabs';
import type { AppShellContextValue } from '../hooks/useAppShell';
import { HOME_PATH } from '../routes/paths';
import { useAccountSettingsReturnPath } from '../features/settings/useAccountSettingsReturnPath';
import { ToastProvider } from '../state/ToastProvider';
import { useToast } from '../state/ToastContext';
import { UiProvider } from '../state/UiProvider';
import { useUi } from '../state/UiContext';
import { findModal } from '../state/uiState';
import { useServerChannels } from '../state/useServerChannels';
import { useServerList } from '../state/useServerList';
import { CreateCategoryModal } from './CreateCategoryModal';
import { CreateChannelModal } from './CreateChannelModal';
import { CreateInviteModal } from './CreateInviteModal';
import { CreateServerModal } from './CreateServerModal';
import { DeleteChannelModal } from './DeleteChannelModal';
import { DeleteServerModal } from './DeleteServerModal';
import { EditChannelModal } from './EditChannelModal';
import { InviteBotModal } from './InviteBotModal';
import { JoinServerModal } from './JoinServerModal';
import { LeaveServerModal } from './LeaveServerModal';
import { ServerBoostModal } from '../features/boosts/ServerBoostModal';
import { MentionToaster } from './MentionToaster';
import { RecoveryCodeNotice } from './RecoveryCodeNotice';
import { PlatformStatusBanner } from './PlatformStatusBanner';
import { ReportModal } from './ReportModal';
import { ReportToaster } from './ReportToaster';
import { FriendRequestNotices } from '../features/friends/FriendRequestNotices';
import { OwnershipTransfersModal } from './OwnershipTransfersModal';
import { ScreenShareStage } from '../features/voice/ScreenShareStage';
import { IncomingCallDialog } from '../features/voice/IncomingCallDialog';
import { MessageSoundPlayer } from '../sounds/MessageSoundPlayer';
import { VoiceRoom } from '../features/voice/VoiceRoom';
import { VoiceProvider } from '../voice/VoiceProvider';
import { InstallAppBanner } from '../pwa/InstallAppBanner';
import { isIOS } from '../pwa/installPlatform';
import { useHideableRail } from '../features/layout/useHideableRail';

/** Desde este ancho los miembros van fijos a la derecha (xl del prototipo). */
const WIDE_QUERY = '(min-width: 1280px)';
/** Desde acá los canales se ven fijos al costado (lg de Tailwind); abajo, en un panel. */
const LARGE_QUERY = '(min-width: 1024px)';

/** Los avisos de membresía no se apilan: uno nuevo reemplaza al anterior. */
const MEMBERSHIP_NOTICE = 'membership';

/** Shell autenticado: todo lo de adentro ve los indicadores de no leídos. */
export function AppShell() {
  return (
    <UnreadProvider>
      <SoundPreferencesProvider>
        {/* Amigos: escucha friend.updated del socket de notificaciones (UnreadProvider). */}
        <FriendsProvider>
          <NotificationSettingsProvider>
            {/* La voz vive en el AppShell para que el audio siga al navegar entre canales. */}
            <VoiceProvider>
              <UiProvider>
                <ToastProvider>
                  <PremiumProvider>
                    <AppShellContent />
                  </PremiumProvider>
                </ToastProvider>
              </UiProvider>
            </VoiceProvider>
          </NotificationSettingsProvider>
        </FriendsProvider>
      </SoundPreferencesProvider>
    </UnreadProvider>
  );
}

/**
 * Providers que dependen de la lista de servidores: el directorio y las transferencias
 * de propiedad (las solicitudes de un servidor suspendido no cuentan en la corona).
 */
function ServerScopedProviders({
  servers,
  children,
}: PropsWithChildren<{ servers: ServerSummary[] }>) {
  const isServerSuspended = useCallback(
    (id: string) => servers.some((server) => server.id === id && server.status === 'suspended'),
    [servers],
  );
  return (
    <OwnershipTransfersProvider isServerSuspended={isServerSuspended}>
      <ServerDirectoryContext.Provider value={servers}>{children}</ServerDirectoryContext.Provider>
    </OwnershipTransfersProvider>
  );
}

function AppShellContent() {
  const { user, accessToken } = useAuth();
  const session = getStoredSession();
  const sessionKey = session?.user.id === user?.id ? session?.refresh_token : accessToken;
  const navigate = useNavigate();
  const location = useLocation();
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
  const messagesRoute = useMatch('/messages/*');
  // /friends es la vista de Amigos de la misma área de mensajes directos.
  const friendsRoute = useMatch('/friends');
  const isDirectMessages = Boolean(messagesRoute || friendsRoute);
  const serverId = serverRoute?.params.serverId;
  const channelRoute = useMatch('/servers/:serverId/channels/:channelId');
  const selectedChannelId = channelRoute?.params.channelId;
  const settingsRoute = useMatch('/servers/:serverId/settings/:tab');
  const settingsTab = settingsRoute?.params.tab;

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
      navigate(HOME_PATH, { replace: true });
    },
    [navigate, notify, setServerStatus],
  );

  const channelData = useServerChannels({
    serverId,
    userId: user?.id,
    sessionKey,
    onSuspended: leaveSuspendedServer,
    onAccessLost: () => {
      notify('Ya no tenés acceso a este servidor.');
      navigate(HOME_PATH, { replace: true });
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
    dispatch({ type: 'serverChanged' });
  }, [dispatch, serverId]);

  // Un id que no está en la lista puede ser un hilo (notificaciones, push, búsqueda):
  // ServerPage lo lleva a su canal padre con el hilo. Mientras getThread no confirme
  // que no es un hilo (misma caché que ThreadRedirect, sin pedirlo dos veces), no
  // se sale; si lo confirma, o no se puede saber, se sale como siempre.
  const isSelectedChannelMissing = Boolean(
    serverId &&
    selectedChannelId &&
    hasChannelsSnapshot &&
    !deniedChannelIds.includes(selectedChannelId) &&
    !visibleChannels.some((channel) => channel.id === selectedChannelId),
  );
  const selectedThreadLookup = useThreadLookup(serverId, selectedChannelId, {
    enabled: isSelectedChannelMissing,
  });
  useEffect(() => {
    if (
      serverId &&
      selectedChannelId &&
      (deniedChannelIds.includes(selectedChannelId) ||
        (isSelectedChannelMissing &&
          (selectedThreadLookup === 'not-thread' || selectedThreadLookup === 'failed')))
    ) {
      navigate(`/servers/${encodeURIComponent(serverId)}`, { replace: true });
    }
  }, [
    serverId,
    selectedChannelId,
    deniedChannelIds,
    isSelectedChannelMissing,
    selectedThreadLookup,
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
    navigate(HOME_PATH, { replace: true });
  }, [currentServer, isCurrentServerSuspended, navigate, notify]);

  const isMembersOpen = ui.isMembersOpen;
  const hasDrawer = ui.isChannelsDrawerOpen || ui.isMembersDrawerOpen;
  useEffect(() => {
    if (settingsRoute || (!hasDrawer && (!currentServer || !isMembersOpen))) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (hasDrawer) {
        dispatch({ type: 'setChannelsDrawer', open: false });
        dispatch({ type: 'setMembersDrawer', open: false });
      } else dispatch({ type: 'setMembersOpen', open: false });
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [currentServer, isMembersOpen, hasDrawer, settingsRoute, dispatch]);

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
      if (event.reason === 'KICKED')
        notify(
          revokedServer
            ? `Fuiste expulsado de ${revokedServer.name}. Podés volver con una invitación.`
            : 'Fuiste expulsado de un servidor. Podés volver con una invitación.',
        );
      if (event.serverId === serverId) navigate(HOME_PATH, { replace: true });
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
      if (event.serverId === serverId) navigate(HOME_PATH, { replace: true });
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
    // Aislaron, levantaron o venció el aislamiento de alguien: la marca de la lista
    // sale de GET /members (el evento es solo un aviso). El estado propio y los
    // permisos de canales ya los recarga UnreadProvider.
    onMemberTimeoutChanged: (event) => {
      if (event.serverId !== serverId) return;
      forceMembersRefresh();
    },
  });

  const leaveCurrentServer = (id: string) => {
    removeServer(id);
    channelData.clear();
    dispatch({ type: 'closeAll' });
    navigate(HOME_PATH, { replace: true });
  };

  const adminCapabilities = { isOwner, canModerate: canModerateMembers };
  // Al cerrar la administración se vuelve a donde estaba (canal o DM), no a la home.
  const openAdmin = (tab: AdminTab) => {
    if (!serverId) return;
    navigate(adminPath(serverId, tab), {
      state: { from: settingsRoute ? location.state?.from : location.pathname },
    });
  };
  const closeAdmin = () =>
    navigate(location.state?.from ?? `/servers/${encodeURIComponent(serverId ?? '')}`);

  // A donde vuelven la X y Esc de Ajustes de la cuenta.
  const accountSettingsReturnPath = useAccountSettingsReturnPath();

  const shellContext: AppShellContextValue = {
    servers,
    channels: visibleChannels,
    categories: channelData.categories,
    deniedChannelIds,
    onChannelAccessDenied: channelData.onChannelAccessDenied,
    hasChannelsSnapshot,
    channelsRevision: channelData.revision,
    channelsError: channelData.error,
    isChannelsRefreshing: channelData.isRefreshing,
    reloadChannels: (afterDenial = false) => channelData.refresh(afterDenial),
    reloadServers: () => serverList.reload(),
    accountSettingsReturnPath,
  };

  const profile = findModal(ui, 'profile');
  const myProfile = findModal(ui, 'myProfile');
  const premiumModal = findModal(ui, 'premium');
  const reportMember = findModal(ui, 'reportMember');
  const transfer = findModal(ui, 'transferOwnership');
  const banMember = findModal(ui, 'banMember');
  const kickMember = findModal(ui, 'kickMember');
  const timeoutMember = findModal(ui, 'timeoutMember');
  const liftMemberTimeout = findModal(ui, 'liftMemberTimeout');
  const ownershipTransfers = findModal(ui, 'ownershipTransfers');
  const leaveServer = findModal(ui, 'leaveServer');
  const deleteServer = findModal(ui, 'deleteServer');
  const createServer = findModal(ui, 'createServer');
  const editChannel = findModal(ui, 'editChannel');
  const deleteChannel = findModal(ui, 'deleteChannel');
  const invite = findModal(ui, 'invite');
  const inviteBot = findModal(ui, 'inviteBot');
  const serverBoosts = findModal(ui, 'serverBoosts');
  const joinServer = findModal(ui, 'joinServer');
  const createCategory = findModal(ui, 'createCategory');
  const createChannel = findModal(ui, 'createChannel');
  const closeModal = () => dispatch({ type: 'close' });

  const isWide = useMediaQuery(WIDE_QUERY);
  const isLarge = useMediaQuery(LARGE_QUERY);
  const [searchParams, setSearchParams] = useSearchParams();
  // ?ownershipTransfers=open (push o historial de una solicitud): abre el modal de
  // transferencias filtrado al servidor y saca el parámetro, para que recargar no lo
  // reabra.
  const openOwnershipTransfers =
    Boolean(serverId) && searchParams.get('ownershipTransfers') === 'open';
  useEffect(() => {
    if (!openOwnershipTransfers || !serverId) return;
    dispatch({ type: 'open', modal: { type: 'ownershipTransfers', serverId } });
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('ownershipTransfers');
        return next;
      },
      { replace: true },
    );
  }, [openOwnershipTransfers, serverId, dispatch, setSearchParams]);
  // La búsqueda de mensajes ocupa el lugar de los miembros, como en el prototipo.
  const isSearching = Boolean(serverId) && searchParams.get('search') === 'messages';
  // La galería multimedia también ocupa ese lugar (?media=image|video|file).
  const isViewingMedia =
    Boolean(serverId) && !isSearching && isServerMediaKind(searchParams.get('media'));
  const sidePanelOpen = isSearching || isViewingMedia;
  const showMembers = !isDirectMessages && Boolean(currentServer) && !sidePanelOpen;
  const membersVisible = showMembers && (isWide ? isMembersOpen : ui.isMembersDrawerOpen);
  const selectedChannel = visibleChannels.find((channel) => channel.id === selectedChannelId);
  const header = headerFor(location.pathname, displayedServer?.name, selectedChannel?.name);
  // iPhone: la barra de servidores se puede ocultar para ganar ancho. Solo en un
  // servidor (en directos la lista de MD no tiene otro camino a los servidores).
  const rail = useHideableRail(isIOS() && !isLarge && !isDirectMessages);
  const serverRail = (
    <ServerRail
      error={serverList.error}
      isLoading={serverList.isLoading}
      onCreateServer={() => dispatch({ type: 'open', modal: { type: 'createServer' } })}
      onOpenProfile={() => dispatch({ type: 'open', modal: { type: 'myProfile' } })}
      onRetry={() => void serverList.reload()}
      servers={servers}
    />
  );
  const closeDrawers = () => {
    dispatch({ type: 'setChannelsDrawer', open: false });
    dispatch({ type: 'setMembersDrawer', open: false });
  };

  return (
    <ServerScopedProviders servers={servers}>
      <div
        className="relative flex h-[var(--app-height,100dvh)] overflow-hidden bg-surface pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-fg"
        data-app-shell=""
        data-members-open={membersVisible || undefined}
        data-mode={isDirectMessages ? 'direct' : 'server'}
      >
        {!rail.hidden
          ? serverRail
          : // Oculta: vuelve junto con el panel de canales, flotando, para poder cambiar de servidor.
            ui.isChannelsDrawerOpen && (
              <div className="absolute inset-y-0 left-0 z-30 flex animate-drawer-left">
                {serverRail}
              </div>
            )}
        {!isDirectMessages && (
          <ChannelSidebar
            key={`channels:${serverId ?? 'home'}`}
            categories={channelData.categories}
            channels={visibleChannels}
            drawer={ui.isChannelsDrawerOpen}
            error={channelData.error}
            isLoading={channelData.isLoading}
            onCloseDrawer={closeDrawers}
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
            onInviteBot={
              serverId
                ? () =>
                    dispatch({
                      type: 'open',
                      modal: {
                        type: 'inviteBot',
                        serverId,
                        serverName: displayedServer?.name ?? 'Servidor de Discordia',
                      },
                    })
                : undefined
            }
            onOpenBoosts={
              serverId
                ? () =>
                    dispatch({
                      type: 'open',
                      modal: {
                        type: 'serverBoosts',
                        serverId,
                        serverName: displayedServer?.name ?? 'Servidor de Discordia',
                      },
                    })
                : undefined
            }
            onOpenAdmin={
              currentServer ? () => openAdmin(defaultAdminTab(adminCapabilities)) : undefined
            }
            onOpenProfile={() => dispatch({ type: 'open', modal: { type: 'myProfile' } })}
            onOpenRoles={currentServer ? () => openAdmin('roles') : undefined}
            onOpenSearch={serverId ? () => navigate({ search: '?search=messages' }) : undefined}
            onOpenMedia={serverId ? () => navigate({ search: '?media=image' }) : undefined}
            onOpenSettings={currentServer ? () => openAdmin('general') : undefined}
            onRetry={() => serverId && void loadChannels(serverId)}
            server={displayedServer}
            serverId={serverId}
          />
        )}

        <section className="flex min-w-0 flex-1 flex-col bg-surface">
          {!isDirectMessages && (
            <AppHeader
              channels={visibleChannels}
              icon={header.icon}
              isMembersOpen={membersVisible}
              mentionCount={totalMentionCount}
              onOpenChannels={() => dispatch({ type: 'setChannelsDrawer', open: true })}
              railToggle={rail.canHide ? { hidden: rail.hidden, onToggle: rail.toggle } : undefined}
              onOpenOwnershipTransfers={() =>
                dispatch({ type: 'open', modal: { type: 'ownershipTransfers' } })
              }
              onToggleMembers={
                showMembers
                  ? () =>
                      isWide
                        ? dispatch({ type: 'toggleMembers' })
                        : dispatch({ type: 'setMembersDrawer', open: !ui.isMembersDrawerOpen })
                  : undefined
              }
              serverId={serverId}
              servers={servers}
              subtitle={selectedChannel ? displayedServer?.name : undefined}
              title={header.title}
            />
          )}
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <PlatformStatusBanner />
            <RecoveryCodeNotice />
            <Outlet context={shellContext} />
            {/* Móvil: voz conectada flotando sobre el composer (el sidebar está oculto). */}
            <div className="pointer-events-none absolute inset-x-0 bottom-[84px] z-10 flex justify-center">
              <VoiceStatusCard />
            </div>
          </main>
        </section>

        {/* Flotante y fuera de <main>: se sigue viendo al navegar entre canales. */}
        <ScreenShareStage />
        {/* Sala completa (pantalla compartida + cuadricula): tapa la app, no corta la llamada. */}
        <VoiceRoom />
        {/* Llamada privada entrante: aviso sobre toda la app, tambien con la sala cerrada. */}
        <IncomingCallDialog />
        <MessageSoundPlayer />
        <FriendRequestNotices />

        {isSearching && (
          <SearchPanelSlot channels={visibleChannels} overlay={!isWide} serverId={serverId} />
        )}
        {isViewingMedia && (
          <MediaPanelSlot channels={visibleChannels} overlay={!isWide} serverId={serverId} />
        )}
        {(ui.isChannelsDrawerOpen || (!isWide && (ui.isMembersDrawerOpen || sidePanelOpen))) && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-20 animate-scrim-in bg-black/50 backdrop-blur-[2px]"
            data-drawer-scrim=""
            onClick={() => {
              closeDrawers();
              if (sidePanelOpen) navigate(location.pathname);
            }}
          />
        )}
        {membersVisible && currentServer && (
          <div
            className={
              isWide
                ? 'flex w-members shrink-0'
                : 'absolute inset-y-0 right-0 z-30 flex w-drawer max-w-[calc(100%-var(--spacing-rail))] animate-drawer-right shadow-2xl'
            }
          >
            <MemberList
              key={`members:${currentServer.id}`}
              currentUserId={user?.id}
              onOpenDirectMessage={(member) => navigate(`/messages/new/${member.userId}`)}
              onOpenProfile={(member) =>
                dispatch({ type: 'open', modal: { type: 'profile', member } })
              }
              onClose={() =>
                isWide
                  ? dispatch({ type: 'setMembersOpen', open: false })
                  : dispatch({ type: 'setMembersDrawer', open: false })
              }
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
              onKickMember={
                canModerateMembers
                  ? (member) => dispatch({ type: 'open', modal: { type: 'kickMember', member } })
                  : undefined
              }
              onTimeoutMember={
                canModerateMembers
                  ? (member) => dispatch({ type: 'open', modal: { type: 'timeoutMember', member } })
                  : undefined
              }
              onLiftMemberTimeout={
                canModerateMembers
                  ? (member) =>
                      dispatch({ type: 'open', modal: { type: 'liftMemberTimeout', member } })
                  : undefined
              }
              onReportMember={(member) =>
                dispatch({ type: 'open', modal: { type: 'reportMember', member } })
              }
              refreshKey={membersRefreshKey}
              server={currentServer}
            />
          </div>
        )}

        {myProfile && (
          <ProfileModal
            onClose={() => dispatch({ type: 'closeType', modal: 'myProfile' })}
            serverCount={servers.length}
          />
        )}

        {/* Después del perfil: se abre encima de él ("Hacete Premium"). */}
        {premiumModal && (
          <PremiumModal onClose={() => dispatch({ type: 'closeType', modal: 'premium' })} />
        )}

        {profile && (
          <MemberProfileModal
            key={profile.member.userId}
            onClose={() => dispatch({ type: 'closeType', modal: 'profile' })}
            onSendDirectMessage={(userId) => {
              dispatch({ type: 'closeType', modal: 'profile' });
              navigate(`/messages/new/${userId}`);
            }}
            userId={profile.member.userId}
          />
        )}

        {settingsRoute &&
          currentServer &&
          (isAdminTab(settingsTab) ? (
            <AdminPanel
              capabilities={adminCapabilities}
              channelNames={Object.fromEntries(
                channelData.allChannels.map((channel) => [channel.id, channel.name]),
              )}
              currentUserId={user?.id}
              onClose={closeAdmin}
              onDelete={() =>
                dispatch({ type: 'open', modal: { type: 'deleteServer', server: currentServer } })
              }
              onLeave={() =>
                dispatch({ type: 'open', modal: { type: 'leaveServer', server: currentServer } })
              }
              onMembersChanged={forceMembersRefresh}
              onOwnershipChanged={() => void serverList.reload()}
              onSelectTab={(tab) =>
                navigate(adminPath(currentServer.id, tab), {
                  replace: true,
                  state: location.state,
                })
              }
              onServerSaved={(saved) =>
                setServers((current) => applyServerUpdate(current, serverUpdateFrom(saved)))
              }
              server={currentServer}
              tab={settingsTab}
            />
          ) : (
            <Navigate replace state={location.state} to={adminPath(currentServer.id, 'general')} />
          ))}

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

        {transfer && currentServer && isOwner && (
          <TransferOwnershipDialog
            member={transfer.recipient}
            onClose={() => dispatch({ type: 'closeType', modal: 'transferOwnership' })}
            onDone={() => {
              dispatch({ type: 'closeType', modal: 'transferOwnership' });
              openAdmin('ownership');
            }}
            server={currentServer}
          />
        )}

        {kickMember && currentServer && canModerateMembers && (
          <KickMemberDialog
            member={kickMember.member}
            server={currentServer}
            onClose={() => dispatch({ type: 'closeType', modal: 'kickMember' })}
            onDone={() => {
              dispatch({ type: 'closeType', modal: 'kickMember' });
              forceMembersRefresh();
            }}
          />
        )}

        {timeoutMember && currentServer && canModerateMembers && (
          <TimeoutMemberDialog
            member={timeoutMember.member}
            onClose={() => dispatch({ type: 'closeType', modal: 'timeoutMember' })}
            onDone={() => {
              dispatch({ type: 'closeType', modal: 'timeoutMember' });
              forceMembersRefresh();
            }}
            server={currentServer}
          />
        )}

        {liftMemberTimeout && currentServer && canModerateMembers && (
          <LiftMemberTimeoutDialog
            member={liftMemberTimeout.member}
            onClose={() => dispatch({ type: 'closeType', modal: 'liftMemberTimeout' })}
            onDone={() => {
              dispatch({ type: 'closeType', modal: 'liftMemberTimeout' });
              forceMembersRefresh();
            }}
            server={currentServer}
          />
        )}

        {banMember && currentServer && canModerateMembers && (
          <BanMemberDialog
            member={banMember.member}
            onClose={() => dispatch({ type: 'closeType', modal: 'banMember' })}
            onDone={() => {
              dispatch({ type: 'closeType', modal: 'banMember' });
              forceMembersRefresh();
            }}
            server={currentServer}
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
            onCreate={(name, template) => serversApi.create({ name, template })}
            // 'open' reemplaza la pila: cierra este modal y abre el de unirse.
            onJoinInstead={() =>
              dispatch({ type: 'open', modal: { type: 'joinServer', fromCreateServer: true } })
            }
            userName={user?.name}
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

        {inviteBot && inviteBot.serverId === serverId && (
          <InviteBotModal
            createInvite={() => invitesApi.create(inviteBot.serverId)}
            joinBot={(code) => musicApi.join(code)}
            onClose={() => dispatch({ type: 'closeType', modal: 'inviteBot' })}
            serverName={inviteBot.serverName}
          />
        )}

        {serverBoosts && serverBoosts.serverId === serverId && (
          <ServerBoostModal
            onClose={() => dispatch({ type: 'closeType', modal: 'serverBoosts' })}
            // Perder el nivel 2 puede quitar el banner: se recarga el servidor.
            onLevelChanged={() => void serverList.reload()}
            serverId={serverBoosts.serverId}
            serverName={serverBoosts.serverName}
          />
        )}

        {joinServer && (
          <JoinServerModal
            onClose={() => dispatch({ type: 'closeType', modal: 'joinServer' })}
            // Volver a "Crear servidor" lo reabre desde el paso de plantillas.
            onBack={
              joinServer.fromCreateServer
                ? () => dispatch({ type: 'open', modal: { type: 'createServer' } })
                : undefined
            }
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
          onOpen={(notification) =>
            navigate(adminPath(notification.serverId, 'reports'), {
              state: { from: location.pathname },
            })
          }
          servers={servers}
        />

        <MentionToaster
          mentions={mentions}
          onDismiss={dismiss}
          messages={channelNotifications}
          onDismissMessage={dismissChannelNotification}
        />
        <InstallAppBanner />
      </div>
    </ServerScopedProviders>
  );
}
