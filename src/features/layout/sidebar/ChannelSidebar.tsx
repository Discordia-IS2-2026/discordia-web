import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import {
  getUserErrorMessage,
  useChannelUnreadWithThreads,
  useNotificationSettings,
  useVoicePresence,
} from '@discordia/core';
import type { Category, Channel, CreatableChannelType, ServerSummary } from '@discordia/core';

import { ChannelContextMenu } from '../../../components/ChannelContextMenu';
import type { ChannelSettingsSection } from '../../../components/ChannelContextMenu';
import { ChannelTopicModal } from '../../../components/ChannelTopicModal';
import { ServerNotificationsMenu } from '../../../components/ServerNotificationsMenu';
import { VoiceStatusBar } from '../../voice/VoiceStatusBar';
import { Button } from '../../../ui/Button';
import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import type { IconName } from '../../../ui/Icon';
import { Spinner } from '../../../ui/Spinner';
import { handleArrowNavigation } from '../../../ui/arrowNavigation';
import { UserPanel } from '../UserPanel';
import { ChannelCategory } from './ChannelCategory';
import { ChannelRow } from './ChannelRow';
import { BoostStatusCard } from '../../boosts/BoostStatusCard';
import { SidebarHeader } from './SidebarHeader';
import { useSidebarReorder } from './useSidebarReorder';

const byPosition = <T extends { position: number; id: string }>(first: T, second: T) =>
  first.position - second.position || first.id.localeCompare(second.id);

export interface ChannelSidebarProps {
  server?: Pick<ServerSummary, 'name' | 'bannerUrl'>;
  serverId?: string;
  channels: Channel[];
  categories: Category[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreateChannel: (type: CreatableChannelType, categoryId: string | null) => void;
  onCreateCategory?: () => void;
  onEditChannel?: (channel: Channel, section?: ChannelSettingsSection) => void;
  canEditChannels?: boolean;
  onMoveChannel?: (channel: Channel, categoryId: string | null, position?: number) => Promise<void>;
  onMoveCategory?: (category: Category, position: number) => Promise<void>;
  onInvitePeople?: () => void;
  onInviteBot?: () => void;
  /** Boosts del servidor: lo ve cualquier miembro. */
  onOpenBoosts?: () => void;
  onOpenSettings?: () => void;
  onOpenRoles?: () => void;
  onOpenAdmin?: () => void;
  onOpenSearch?: () => void;
  /** Galería multimedia del servidor (imágenes, videos y archivos). */
  onOpenMedia?: () => void;
  onOpenProfile?: () => void;
  /** Abierto como panel desplegable (móvil): se puede cerrar. */
  drawer?: boolean;
  onCloseDrawer?: () => void;
}

/** Canales del servidor agrupados por categoría, con voz conectada y panel de usuario. */
export function ChannelSidebar({
  server,
  serverId,
  channels,
  categories,
  isLoading,
  error,
  onRetry,
  onCreateChannel,
  onCreateCategory,
  onEditChannel,
  canEditChannels = Boolean(onEditChannel),
  onMoveChannel,
  onMoveCategory,
  onInvitePeople,
  onInviteBot,
  onOpenBoosts,
  onOpenSettings,
  onOpenRoles,
  onOpenAdmin,
  onOpenSearch,
  onOpenMedia,
  onOpenProfile = () => {},
  drawer = false,
  onCloseDrawer = () => {},
}: ChannelSidebarProps) {
  const { pathname } = useLocation();
  const notificationSettings = useNotificationSettings();
  const [collapsed, setCollapsed] = useState<Set<string | null>>(new Set());
  const [topicChannelId, setTopicChannelId] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [serverMenu, setServerMenu] = useState<{ x: number; y: number } | null>(null);
  const [channelMenu, setChannelMenu] = useState<{ channel: Channel; x: number; y: number } | null>(
    null,
  );
  const serverMenuOrigin = useRef<HTMLButtonElement | null>(null);
  const channelMenuOrigin = useRef<HTMLElement | null>(null);

  const closeServerMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) serverMenuOrigin.current?.focus();
    setServerMenu(null);
  }, []);
  const closeChannelMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) channelMenuOrigin.current?.focus();
    setChannelMenu(null);
  }, []);
  useEffect(() => {
    setChannelMenu(null);
    setServerMenu(null);
  }, [serverId, pathname]);

  const reorder = useSidebarReorder({
    channels,
    categories,
    enabled: !isLoading && !error,
    onMoveChannel,
    onMoveCategory,
    onExpand: (categoryId) =>
      setCollapsed((current) => {
        const next = new Set(current);
        next.delete(categoryId);
        return next;
      }),
  });

  // Presencia de voz en tiempo real de los canales de ESTE servidor.
  const voiceChannelIds = useMemo(
    () => channels.filter((channel) => channel.type === 'VOICE').map((channel) => channel.id),
    [channels],
  );
  const { presence: voicePresence } = useVoicePresence(voiceChannelIds);
  // Una vez para toda la lista: cada canal suma lo de sus hilos (un getThread por hilo
  // con no leídos, con caché).
  const channelUnread = useChannelUnreadWithThreads(serverId, channels);

  // Optimista: el cambio ya se ve; si el backend lo rechaza vuelve atrás y se avisa.
  const saveNotificationSetting = (save: () => Promise<void>) => {
    setNotificationError(null);
    save().catch((caught: unknown) =>
      setNotificationError(
        getUserErrorMessage(caught, 'No se pudo guardar la preferencia de notificaciones.'),
      ),
    );
  };

  const groups = [{ id: null, name: 'Sin categoría' }, ...[...categories].sort(byPosition)];
  const topicChannel = channels.find((channel) => channel.id === topicChannelId);
  const closeOnMobile = () => drawer && onCloseDrawer();

  return (
    <aside
      aria-label={server ? `Canales de ${server.name}` : 'Canales'}
      className={cx(
        'flex w-sidebar shrink-0 flex-col border-r border-white/5 bg-surface',
        drawer
          ? 'absolute inset-y-0 left-rail z-30 animate-drawer-left shadow-2xl'
          : 'hidden lg:flex',
      )}
      data-server-sidebar=""
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          reorder.clearHints();
      }}
    >
      {server && serverId ? (
        <SidebarHeader
          bannerUrl={server.bannerUrl}
          isMenuOpen={Boolean(serverMenu)}
          menuButtonRef={serverMenuOrigin}
          muted={notificationSettings.serverSetting(serverId)?.muted ?? false}
          name={server.name}
          onClose={drawer ? onCloseDrawer : undefined}
          onOpenAdmin={onOpenAdmin}
          onToggleMenu={(event) => {
            if (serverMenu) {
              setServerMenu(null);
              return;
            }
            const bounds = event.currentTarget.getBoundingClientRect();
            setServerMenu({ x: bounds.left + 8, y: bounds.bottom });
          }}
          onOpenMenuAt={(x, y) => setServerMenu({ x, y })}
        />
      ) : (
        <div className="flex h-header shrink-0 items-center border-b border-white/5 px-4 font-bold">
          {server?.name ?? 'Tus servidores'}
        </div>
      )}

      <div
        className="min-h-0 flex-1 overflow-y-auto p-3"
        onKeyDown={(event) => handleArrowNavigation(event, '[data-channel-link]')}
      >
        {server ? (
          <>
            {onOpenSearch && (
              <button
                className="mb-4 flex w-full items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-sm text-fg-subtle transition-colors hover:bg-white/10"
                onClick={() => {
                  onOpenSearch();
                  closeOnMobile();
                }}
                type="button"
              >
                <Icon name="search" /> Buscar
              </button>
            )}
            <ul aria-label="Acciones del servidor" className="mb-5 space-y-0.5">
              {onOpenMedia && (
                <SidebarAction
                  icon="image"
                  onClick={() => {
                    onOpenMedia();
                    closeOnMobile();
                  }}
                >
                  Archivos multimedia
                </SidebarAction>
              )}
              {onOpenSettings && (
                <SidebarAction icon="settings" onClick={onOpenSettings}>
                  Ajustes del servidor
                </SidebarAction>
              )}
              <SidebarAction disabled={!onOpenRoles} icon="users" onClick={onOpenRoles}>
                Canales y roles
              </SidebarAction>
              {onInvitePeople && (
                <SidebarAction icon="plus" onClick={onInvitePeople} tone="success">
                  Invitar a personas
                </SidebarAction>
              )}
              {onInviteBot && (
                <SidebarAction icon="volume" onClick={onInviteBot}>
                  Invitar bot de música
                </SidebarAction>
              )}
              {onOpenBoosts && serverId && (
                <li>
                  <BoostStatusCard onOpen={onOpenBoosts} serverId={serverId} />
                </li>
              )}
              {onCreateCategory && (
                <SidebarAction
                  disabled={isLoading || Boolean(error)}
                  icon="plus"
                  onClick={onCreateCategory}
                >
                  Crear categoría
                </SidebarAction>
              )}
            </ul>

            {isLoading && channels.length === 0 && (
              <p className="flex items-center gap-2 px-2 py-4 text-sm text-fg-subtle" role="status">
                <Spinner /> Cargando canales y categorías...
              </p>
            )}
            {error && (
              <div
                className="mb-4 grid gap-1 rounded-xl border border-danger-400/20 bg-danger-500/5 p-3 text-xs"
                role="alert"
              >
                <strong className="text-danger-300">Canales y categorías no disponibles</strong>
                <span className="text-fg-subtle">{error}</span>
                <Button
                  className="mt-1 justify-self-start"
                  onClick={onRetry}
                  size="sm"
                  variant="secondary"
                >
                  Inténtalo de nuevo
                </Button>
              </div>
            )}
            {!isLoading && !error && channels.length === 0 && (
              <p className="px-2 py-4 text-sm text-fg-subtle">
                Este servidor todavía no tiene canales.
              </p>
            )}
            {reorder.isDragging && (
              <div
                aria-live="polite"
                className="mb-3 grid rounded-xl bg-primary-500/10 px-3 py-2 text-xs"
                role="status"
              >
                <strong className="text-primary-200">
                  Moviendo{' '}
                  {reorder.draggedChannel
                    ? `#${reorder.draggedChannel.name}`
                    : reorder.draggedCategory?.name}
                </strong>
                <span className="text-fg-subtle">
                  {reorder.dropHint?.label ?? 'Arrastrá a una nueva posición'}
                </span>
              </div>
            )}
            {reorder.isMoving && (
              <p className="mb-2 px-2 text-xs text-fg-subtle" role="status">
                Guardando el orden...
              </p>
            )}
            {[notificationError, reorder.moveError].map(
              (message) =>
                message && (
                  <p className="mb-2 px-2 text-xs text-danger-300" key={message} role="alert">
                    {message}
                  </p>
                ),
            )}

            {!isLoading &&
              serverId &&
              groups.map((group) => {
                const groupChannels = channels
                  .filter((channel) => channel.categoryId === group.id)
                  .sort(byPosition);
                // "Sin categoría" vacía solo hace falta como destino al arrastrar.
                if (
                  group.id === null &&
                  groupChannels.length === 0 &&
                  categories.length > 0 &&
                  !reorder.isDragging
                )
                  return null;
                return (
                  <ChannelCategory
                    collapsed={collapsed.has(group.id)}
                    group={group}
                    isEmpty={groupChannels.length === 0}
                    key={group.id ?? 'uncategorized'}
                    onCreateChannel={
                      canEditChannels ? () => onCreateChannel('TEXT', group.id) : undefined
                    }
                    onToggle={() =>
                      setCollapsed((current) => {
                        const next = new Set(current);
                        if (next.has(group.id)) next.delete(group.id);
                        else next.add(group.id);
                        return next;
                      })
                    }
                    reorder={reorder}
                  >
                    {groupChannels.map((channel) => (
                      <ChannelRow
                        channel={channel}
                        key={channel.id}
                        onCloseMenu={() => setChannelMenu(null)}
                        onNavigate={closeOnMobile}
                        onOpenMenu={(menuChannel, origin, x, y) => {
                          if (reorder.isDragging) return;
                          channelMenuOrigin.current = origin;
                          setChannelMenu({ channel: menuChannel, x, y });
                        }}
                        onViewTopic={(topic) => setTopicChannelId(topic.id)}
                        participants={voicePresence[channel.id] ?? []}
                        reorder={reorder}
                        serverId={serverId}
                        unreadState={channelUnread(channel.id)}
                      />
                    ))}
                  </ChannelCategory>
                );
              })}
          </>
        ) : (
          <p className="px-2 py-4 text-sm leading-6 text-fg-subtle">
            Elegí un servidor de la barra lateral o creá uno nuevo para ver sus canales.
          </p>
        )}
      </div>

      {/* Panel de voz conectada (silenciar / salir). */}
      <VoiceStatusBar />
      <UserPanel onOpenProfile={onOpenProfile} />

      {topicChannel && (
        <ChannelTopicModal channel={topicChannel} onClose={() => setTopicChannelId(null)} />
      )}
      {serverId &&
        channelMenu &&
        channelMenu.channel.serverId === serverId &&
        channels.some((channel) => channel.id === channelMenu.channel.id) && (
          <ChannelContextMenu
            channelId={channelMenu.channel.id}
            key={channelMenu.channel.id}
            name={channelMenu.channel.name}
            onClose={closeChannelMenu}
            onNotificationChange={(setting) => {
              closeChannelMenu();
              saveNotificationSetting(() =>
                notificationSettings.updateChannel(serverId, channelMenu.channel.id, setting),
              );
            }}
            onSelect={
              onEditChannel &&
              ((section) => {
                closeChannelMenu();
                onEditChannel(channelMenu.channel, section);
              })
            }
            serverId={serverId}
            x={channelMenu.x}
            y={channelMenu.y}
          />
        )}
      {server && serverId && serverMenu && (
        <ServerNotificationsMenu
          name={server.name}
          onChange={(setting) => {
            closeServerMenu();
            saveNotificationSetting(() => notificationSettings.updateServer(serverId, setting));
          }}
          onClose={closeServerMenu}
          serverId={serverId}
          x={serverMenu.x}
          y={serverMenu.y}
        />
      )}
    </aside>
  );
}

interface SidebarActionProps {
  icon: IconName;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'success';
  children: ReactNode;
}

function SidebarAction({ icon, onClick, disabled, tone, children }: SidebarActionProps) {
  return (
    <li>
      <button
        className={cx(
          'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-white/5 hover:text-fg disabled:opacity-50 disabled:hover:bg-transparent',
          tone === 'success' ? 'text-success-400' : 'text-fg-muted',
        )}
        disabled={disabled}
        onClick={onClick}
        type="button"
      >
        <Icon name={icon} size={18} />
        {children}
      </button>
    </li>
  );
}
