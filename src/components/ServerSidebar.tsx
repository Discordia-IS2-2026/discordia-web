import { getUserErrorMessage } from '@discordia/core';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useNotificationSettings, useUnread, useVoicePresence } from '@discordia/core';
import type {
  Category,
  Channel,
  ChannelType,
  ServerSummary,
  VoicePresenceState,
} from '@discordia/core';
import { ChannelTopicModal } from './ChannelTopicModal';
import { BellOffIcon } from './BellOffIcon';
import { ChannelContextMenu } from './ChannelContextMenu';
import { ServerNotificationsMenu } from './ServerNotificationsMenu';
import type { ChannelSettingsSection } from './ChannelContextMenu';
import { LogoutButton } from './LogoutButton';
import { MentionBadge } from './MentionBadge';
import { UserProfileMenu } from './UserProfileMenu';
import { VoiceBar } from './voice/VoiceBar';
import { VoiceParticipantList } from './voice/VoiceParticipantList';
import { useVoice } from '../voice/useVoice';

function setDragPreview(event: React.DragEvent, label: string) {
  if (!event.dataTransfer.setDragImage) return;
  const preview = document.createElement('div');
  preview.className = 'sidebar-drag-preview';
  preview.textContent = label;
  document.body.appendChild(preview);
  event.dataTransfer.setDragImage(preview, 12, 16);
  setTimeout(() => preview.remove(), 0);
}

interface ServerSidebarProps {
  server?: Pick<ServerSummary, 'name' | 'bannerUrl'>;
  serverId?: string;
  channels: Channel[];
  categories: Category[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreateChannel: (type: ChannelType, categoryId: string | null) => void;
  onCreateCategory?: () => void;
  onEditChannel?: (channel: Channel, section?: ChannelSettingsSection) => void;
  canEditChannels?: boolean;
  onMoveChannel?: (channel: Channel, categoryId: string | null, position?: number) => Promise<void>;
  onMoveCategory?: (category: Category, position: number) => Promise<void>;
  onInvitePeople?: () => void;
  onOpenSettings?: () => void;
  onOpenRoles?: () => void;
}

export function ServerSidebar({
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
  onOpenSettings,
  onOpenRoles,
}: ServerSidebarProps) {
  const { pathname } = useLocation();
  const notificationSettings = useNotificationSettings();
  const [serverMenu, setServerMenu] = useState<{ x: number; y: number } | null>(null);
  // Un banner que no carga (URL vencida o caída del storage) deja la cabecera de siempre.
  const [failedBanner, setFailedBanner] = useState<string | null>(null);
  const banner = server?.bannerUrl && server.bannerUrl !== failedBanner ? server.bannerUrl : null;
  const serverMenuOrigin = useRef<HTMLButtonElement | null>(null);
  const closeServerMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) serverMenuOrigin.current?.focus();
    setServerMenu(null);
  }, []);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  // Optimista: el cambio ya se ve; si el backend lo rechaza vuelve atrás y se avisa.
  const saveNotificationSetting = (save: () => Promise<void>) => {
    setNotificationError(null);
    save().catch((error: unknown) =>
      setNotificationError(
        getUserErrorMessage(error, 'No se pudo guardar la preferencia de notificaciones.'),
      ),
    );
  };
  const [channelMenu, setChannelMenu] = useState<{
    channel: Channel;
    x: number;
    y: number;
  } | null>(null);
  const channelMenuOrigin = useRef<HTMLElement | null>(null);
  const closeChannelMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) channelMenuOrigin.current?.focus();
    setChannelMenu(null);
  }, []);
  useEffect(() => {
    setChannelMenu(null);
    setServerMenu(null);
  }, [serverId, pathname]);
  // Presencia de voz en tiempo real de los canales de ESTE servidor.
  const voiceChannelIds = useMemo(
    () => channels.filter((channel) => channel.type === 'VOICE').map((channel) => channel.id),
    [channels],
  );
  const { presence: voicePresence } = useVoicePresence(voiceChannelIds);
  const [draggedChannel, setDraggedChannel] = useState<Channel | null>(null);
  const [draggedCategory, setDraggedCategory] = useState<Category | null>(null);
  const [dropCategoryId, setDropCategoryId] = useState<string | null | undefined>(undefined);
  const [dropHint, setDropHint] = useState<{
    kind: 'channel' | 'category' | 'append';
    id: string | null;
    edge: 'before' | 'after';
    label: string;
  } | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const movingRef = useRef(false);
  const canMove = !!onMoveChannel && !isMoving && !isLoading && !error;
  const endDrag = () => {
    setDraggedChannel(null);
    setDraggedCategory(null);
    setDropCategoryId(undefined);
    setDropHint(null);
  };
  const commitMove = async (operation: () => Promise<void>, categoryId?: string | null) => {
    if (movingRef.current) return;
    endDrag();
    movingRef.current = true;
    setIsMoving(true);
    setMoveError(null);
    try {
      await operation();
      if (categoryId !== undefined)
        setCollapsedCategories((current) => {
          const next = new Set(current);
          next.delete(categoryId);
          return next;
        });
    } catch (error) {
      setMoveError(getUserErrorMessage(error, 'No se pudo guardar el nuevo orden.'));
    } finally {
      movingRef.current = false;
      setIsMoving(false);
    }
  };
  const [topicChannelId, setTopicChannelId] = useState<string | null>(null);
  const topicChannel = channels.find((channel) => channel.id === topicChannelId);
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string | null>>(new Set());
  const groups = [
    { id: null, name: 'Sin categoría' },
    ...[...categories].sort(
      (first, second) => first.position - second.position || first.id.localeCompare(second.id),
    ),
  ];
  const renderChannels = (categoryId: string | null) => (
    <ChannelGroup
      canEdit={Boolean(onEditChannel)}
      channels={channels
        .filter((channel) => channel.categoryId === categoryId)
        .sort(
          (first, second) => first.position - second.position || first.id.localeCompare(second.id),
        )}
      onOpenMenu={(channel, origin, x, y) => {
        if (draggedChannel || draggedCategory) return;
        channelMenuOrigin.current = origin;
        setChannelMenu({ channel, x, y });
      }}
      onCloseMenu={() => setChannelMenu(null)}
      canDrag={canMove}
      draggedChannelId={draggedChannel?.id}
      onDragStart={setDraggedChannel}
      onDragEnd={endDrag}
      dropTarget={dropHint?.kind === 'channel' ? dropHint : null}
      onDragOverChannel={(event, channel) => {
        if (!canMove || !draggedChannel) return;
        event.preventDefault();
        event.stopPropagation();
        setDropCategoryId(undefined);
        if (draggedChannel.id === channel.id) {
          setDropHint(null);
          return;
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        const edge = event.clientY >= bounds.top + bounds.height / 2 ? 'after' : 'before';
        setDropHint({
          kind: 'channel',
          id: channel.id,
          edge,
          label: `${edge === 'before' ? 'Antes de' : 'Después de'} #${channel.name}`,
        });
      }}
      onDropChannel={async (event, target) => {
        if (!canMove || !draggedChannel) return;
        event.preventDefault();
        event.stopPropagation();
        if (draggedChannel.id === target.id) {
          endDrag();
          return;
        }
        const source = draggedChannel;
        const bounds = event.currentTarget.getBoundingClientRect();
        const after = event.clientY >= bounds.top + bounds.height / 2;
        const position =
          target.position +
          (after ? 1 : 0) -
          (source.categoryId === target.categoryId && source.position < target.position ? 1 : 0);
        await commitMove(
          () => onMoveChannel!(source, target.categoryId, position),
          target.categoryId,
        );
      }}
      onViewTopic={(channel) => setTopicChannelId(channel.id)}
      serverId={serverId}
      voicePresence={voicePresence}
    />
  );

  return (
    <aside
      className={`server-sidebar${draggedChannel || draggedCategory ? ' sidebar-reordering' : ''}`}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setDropHint(null);
          setDropCategoryId(undefined);
        }
      }}
    >
      {server && serverId ? (
        <button
          ref={serverMenuOrigin}
          aria-expanded={Boolean(serverMenu)}
          aria-haspopup="menu"
          aria-label={`Opciones de ${server.name}`}
          className={`sidebar-title sidebar-title-button${banner ? ' sidebar-title-with-banner' : ''}`}
          onClick={(event) => {
            if (serverMenu) {
              setServerMenu(null);
              return;
            }
            const bounds = event.currentTarget.getBoundingClientRect();
            setServerMenu({ x: bounds.left + 8, y: bounds.bottom });
          }}
          type="button"
        >
          {/* Como en Discord: imagen ancha arriba de los canales, con el nombre encima. */}
          {banner && (
            <span aria-hidden="true" className="sidebar-banner">
              <img alt="" onError={() => setFailedBanner(banner)} src={banner} />
            </span>
          )}
          <div>
            <span className="sidebar-kicker">Servidor</span>
            <strong>{server.name}</strong>
          </div>
          {notificationSettings.serverSetting(serverId)?.muted && (
            <BellOffIcon className="sidebar-muted-icon" label="Silenciado" size={15} />
          )}
          <span aria-hidden="true">⌄</span>
        </button>
      ) : (
        <div className="sidebar-title">
          <div>
            <span className="sidebar-kicker">Servidor</span>
            <strong>{server?.name ?? 'Tus servidores'}</strong>
          </div>
          <span aria-hidden="true">⌄</span>
        </div>
      )}

      <div className="sidebar-scroll">
        {server && onOpenSettings && (
          <button className="sidebar-action" onClick={onOpenSettings} type="button">
            <span aria-hidden="true">⚙</span> Ajustes del servidor
          </button>
        )}
        {server ? (
          <>
            <button className="sidebar-action" type="button">
              <span aria-hidden="true">◉</span>
              Guía del servidor
            </button>
            <button
              className="sidebar-action"
              type="button"
              disabled={!onOpenRoles}
              onClick={onOpenRoles}
            >
              <span aria-hidden="true">☷</span>
              Canales y roles
            </button>
            {onInvitePeople && (
              <button
                className="sidebar-action invite-people-action"
                onClick={onInvitePeople}
                type="button"
              >
                <span aria-hidden="true">＋</span>
                Invitar a personas
              </button>
            )}

            {onCreateCategory && (
              <button
                className="sidebar-action"
                disabled={isLoading || !!error}
                onClick={onCreateCategory}
                type="button"
              >
                <span aria-hidden="true">+</span> Crear categoría
              </button>
            )}
            {isLoading && channels.length === 0 && (
              <div className="sidebar-load-state" role="status">
                <span className="spinner" aria-hidden="true" />
                Cargando canales y categorías...
              </div>
            )}

            {error && (
              <div className="sidebar-error" role="alert">
                <strong>Canales y categorías no disponibles</strong>
                <span>{error}</span>
                <button onClick={onRetry} type="button">
                  Inténtalo de nuevo
                </button>
              </div>
            )}

            {!isLoading && !error && channels.length === 0 && (
              <div className="sidebar-empty-state">Este servidor todavía no tiene canales.</div>
            )}
            {(draggedChannel || draggedCategory) && (
              <div className="reorder-preview" role="status" aria-live="polite">
                <strong>
                  Moviendo {draggedChannel ? `#${draggedChannel.name}` : draggedCategory?.name}
                </strong>
                <span>{dropHint?.label ?? 'Arrastra a una nueva posición'}</span>
              </div>
            )}
            {isMoving && <p role="status">Guardando el orden...</p>}
            {notificationError && (
              <p className="form-error" role="alert">
                {notificationError}
              </p>
            )}
            {moveError && (
              <p className="form-error" role="alert">
                {moveError}
              </p>
            )}

            {!isLoading &&
              groups.map((group) => (
                <section
                  className={`sidebar-category${dropCategoryId === group.id ? ' channel-drop-target' : ''}${draggedCategory?.id === group.id ? ' category-dragging' : ''}${dropHint?.kind === 'category' && dropHint.id === group.id ? ` reorder-drop-${dropHint.edge}` : ''}${dropHint?.kind === 'append' && dropHint.id === group.id ? ' reorder-drop-after' : ''}`}
                  key={group.id ?? 'uncategorized'}
                  onDragOver={(event) => {
                    if (
                      !canMove ||
                      (!draggedChannel && !(draggedCategory && group.id && onMoveCategory))
                    )
                      return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDropCategoryId(group.id);
                    if (draggedCategory) {
                      const target = categories.find((category) => category.id === group.id);
                      if (!target || target.id === draggedCategory.id) {
                        setDropHint(null);
                        return;
                      }
                      const edge = draggedCategory.position < target.position ? 'after' : 'before';
                      setDropHint({
                        kind: 'category',
                        id: target.id,
                        edge,
                        label: `${edge === 'before' ? 'Antes de' : 'Después de'} ${target.name}`,
                      });
                    } else {
                      setDropHint({
                        kind: 'append',
                        id: group.id,
                        edge: 'after',
                        label: `Al final de ${group.name}`,
                      });
                    }
                  }}
                  onDragLeave={(event) => {
                    if (
                      !(event.relatedTarget instanceof Node) ||
                      !event.currentTarget.contains(event.relatedTarget)
                    ) {
                      setDropCategoryId(undefined);
                      setDropHint(null);
                    }
                  }}
                  onDrop={async (event) => {
                    if (canMove && draggedCategory && group.id && onMoveCategory) {
                      event.preventDefault();
                      event.stopPropagation();
                      const target = categories.find((category) => category.id === group.id)!;
                      const source = draggedCategory;
                      if (source.id !== target.id)
                        await commitMove(() => onMoveCategory(source, target.position));
                      return;
                    }
                    if (!canMove || !draggedChannel || movingRef.current) return;
                    event.preventDefault();
                    const channel = draggedChannel;
                    const position = channels.filter(
                      (item) => item.categoryId === group.id && item.id !== channel.id,
                    ).length;
                    await commitMove(() => onMoveChannel!(channel, group.id, position), group.id);
                  }}
                >
                  <div className="category-heading">
                    <button
                      className="category-toggle"
                      draggable={!!group.id && !!onMoveCategory && canMove}
                      title={
                        group.id && onMoveCategory
                          ? 'Arrastra para reordenar la categoría; haz clic para contraer'
                          : undefined
                      }
                      onDragStart={(event) => {
                        if (!group.id || !onMoveCategory || !canMove) {
                          event.preventDefault();
                          return;
                        }
                        event.stopPropagation();
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', group.id);
                        setDragPreview(event, group.name);
                        setDraggedChannel(null);
                        setDraggedCategory(
                          categories.find((category) => category.id === group.id)!,
                        );
                      }}
                      onDragEnd={endDrag}
                      aria-expanded={!collapsedCategories.has(group.id)}
                      aria-controls={`category-${group.id}`}
                      onClick={() =>
                        setCollapsedCategories((current) => {
                          const next = new Set(current);
                          if (next.has(group.id)) next.delete(group.id);
                          else next.add(group.id);
                          return next;
                        })
                      }
                      type="button"
                    >
                      <span aria-hidden="true">
                        {collapsedCategories.has(group.id) ? '▸' : '▾'}
                      </span>
                      {group.name}
                    </button>
                    {canEditChannels && (
                      <button
                        className="channel-add-button"
                        aria-label={`Crear canal en ${group.name}`}
                        title={`Crear canal en ${group.name}`}
                        onClick={() => onCreateChannel('TEXT', group.id)}
                        type="button"
                      >
                        +
                      </button>
                    )}
                  </div>
                  <div id={`category-${group.id}`} hidden={collapsedCategories.has(group.id)}>
                    {renderChannels(group.id)}
                    {!channels.some((channel) => channel.categoryId === group.id) && (
                      <p className="category-empty-state">Todavía no hay canales.</p>
                    )}
                  </div>
                </section>
              ))}
          </>
        ) : (
          <div className="sidebar-empty-state sidebar-home-state">
            Selecciona un servidor de la barra lateral o crea uno nuevo para ver sus canales.
          </div>
        )}
      </div>

      {/* Panel de voz conectada (mute / salir). */}
      <VoiceBar />

      <div className="user-panel">
        <UserProfileMenu />
        <LogoutButton />
      </div>
      {topicChannel && (
        <ChannelTopicModal channel={topicChannel} onClose={() => setTopicChannelId(null)} />
      )}
      {serverId &&
        channelMenu &&
        channelMenu.channel.serverId === serverId &&
        channels.some((channel) => channel.id === channelMenu.channel.id) && (
          <ChannelContextMenu
            key={channelMenu.channel.id}
            name={channelMenu.channel.name}
            serverId={serverId}
            channelId={channelMenu.channel.id}
            x={channelMenu.x}
            y={channelMenu.y}
            onClose={closeChannelMenu}
            onSelect={
              onEditChannel &&
              ((section) => {
                closeChannelMenu();
                onEditChannel(channelMenu.channel, section);
              })
            }
            onNotificationChange={
              channelMenu.channel.type === 'TEXT'
                ? (setting) => {
                    closeChannelMenu();
                    saveNotificationSetting(() =>
                      notificationSettings.updateChannel(serverId, channelMenu.channel.id, setting),
                    );
                  }
                : undefined
            }
          />
        )}
      {server && serverId && serverMenu && (
        <ServerNotificationsMenu
          name={server.name}
          serverId={serverId}
          x={serverMenu.x}
          y={serverMenu.y}
          onClose={closeServerMenu}
          onChange={(setting) => {
            closeServerMenu();
            saveNotificationSetting(() => notificationSettings.updateServer(serverId, setting));
          }}
        />
      )}
    </aside>
  );
}

interface ChannelGroupProps {
  channels: Channel[];
  canDrag: boolean;
  draggedChannelId?: string;
  onDragStart: (channel: Channel) => void;
  onDragEnd: () => void;
  dropTarget: { id: string | null; edge: 'before' | 'after' } | null;
  onDragOverChannel: (event: React.DragEvent<HTMLDivElement>, channel: Channel) => void;
  onDropChannel: (event: React.DragEvent<HTMLDivElement>, channel: Channel) => Promise<void>;
  serverId?: string;
  /** Puede editar canales: los de voz tienen menú solo para eso. */
  canEdit: boolean;
  onOpenMenu: (channel: Channel, origin: HTMLElement, x: number, y: number) => void;
  onCloseMenu: () => void;
  onViewTopic: (channel: Channel) => void;
  voicePresence: VoicePresenceState;
}

function ChannelGroup({
  channels,
  onOpenMenu,
  onCloseMenu,
  onViewTopic,
  canDrag,
  draggedChannelId,
  onDragStart,
  onDragEnd,
  dropTarget,
  onDragOverChannel,
  onDropChannel,
  serverId,
  voicePresence,
  canEdit,
}: ChannelGroupProps) {
  const { isChannelUnread, channelMentionCount } = useUnread();
  const { channelSetting } = useNotificationSettings();
  const voice = useVoice();

  return (
    <div className="channel-group">
      {channels.map((channel) => {
        // isChannelUnread ya excluye el canal abierto en ChannelView; `selected`
        // cubre además el instante antes de que la vista lo registre.
        const unread = isChannelUnread(channel.id);
        const mentions = channelMentionCount(channel.id);
        // Solo si ESTE canal de texto está silenciado: el servidor silenciado se ve en el
        // rail y en el encabezado, y los canales de voz no notifican. Nombre y badges no cambian.
        const muted = channel.type === 'TEXT' && Boolean(channelSetting(channel.id)?.muted);
        // Los de voz no tienen opciones de notificación: sin edición, no hay menú.
        const hasMenu = Boolean(serverId) && (channel.type === 'TEXT' || canEdit);
        const renderContent = (showUnread: boolean) => (
          <>
            {showUnread && (
              <span
                aria-label="tiene mensajes sin leer"
                className="channel-unread-dot"
                role="img"
              />
            )}
            <span
              className={`channel-symbol${channel.type === 'VOICE' ? ' voice-symbol' : ''}`}
              aria-hidden="true"
            >
              {channel.type === 'VOICE' ? '◖' : '#'}
            </span>
            {channel.name}
            {muted && <BellOffIcon className="channel-muted-icon" label="Silenciado" size={14} />}
            {showUnread && <MentionBadge className="channel-mention-badge" count={mentions} />}
          </>
        );

        const handleDragStart = (event: React.DragEvent) => {
          if (!canDrag) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', channel.id);
          setDragPreview(event, `#${channel.name}`);
          onDragStart(channel);
        };

        const isVoice = channel.type === 'VOICE';
        const isActiveVoice = voice.activeChannel?.id === channel.id;

        return (
          <Fragment key={channel.id}>
            <div
              className={`channel-row${draggedChannelId === channel.id ? ' channel-dragging' : ''}${dropTarget?.id === channel.id ? ` reorder-drop-${dropTarget.edge}` : ''}`}
              onClickCapture={onCloseMenu}
              onDragStartCapture={onCloseMenu}
              onContextMenu={(event) => {
                if (!hasMenu) return;
                event.preventDefault();
                onOpenMenu(
                  channel,
                  event.currentTarget.querySelector<HTMLElement>('.channel-item')!,
                  event.clientX,
                  event.clientY,
                );
              }}
              onKeyDown={(event) => {
                if (
                  !hasMenu ||
                  !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
                )
                  return;
                event.preventDefault();
                const origin = event.target as HTMLElement;
                const bounds = origin.getBoundingClientRect();
                onOpenMenu(channel, origin, bounds.left, bounds.bottom);
              }}
              onDragOver={(event) => {
                if (!canDrag || !draggedChannelId) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = 'move';
                onDragOverChannel(event, channel);
              }}
              onDrop={(event) => void onDropChannel(event, channel)}
            >
              {isVoice ? (
                // Un canal de voz no abre un chat: al hacer click, te conecta a la voz.
                <button
                  aria-label={`Unirse al canal de voz ${channel.name}`}
                  className={`channel-item voice-channel${isActiveVoice ? ' selected' : ''}`}
                  disabled={voice.status === 'connecting'}
                  draggable={canDrag}
                  onClick={() =>
                    void voice.join({
                      id: channel.id,
                      name: channel.name,
                      serverId: channel.serverId,
                    })
                  }
                  onDragStart={handleDragStart}
                  onDragEnd={onDragEnd}
                  title={channel.topic ?? undefined}
                  type="button"
                >
                  {renderContent(false)}
                </button>
              ) : serverId ? (
                <NavLink
                  className={({ isActive }) =>
                    `channel-item${isActive ? ' selected' : unread ? ' unread' : ''}`
                  }
                  draggable={canDrag}
                  onDragStart={handleDragStart}
                  onDragEnd={onDragEnd}
                  title={channel.topic ?? undefined}
                  to={`/servers/${serverId}/channels/${channel.id}`}
                >
                  {({ isActive }) => renderContent(unread && !isActive)}
                </NavLink>
              ) : (
                <button
                  className={`channel-item${unread ? ' unread' : ''}`}
                  draggable={canDrag}
                  onDragStart={handleDragStart}
                  onDragEnd={onDragEnd}
                  title={channel.topic ?? undefined}
                  type="button"
                >
                  {renderContent(unread)}
                </button>
              )}

              <button
                aria-label={`Ver tema de ${channel.name}`}
                className="channel-topic-button"
                onClick={() => onViewTopic(channel)}
                title="Ver el tema del canal"
                type="button"
              >
                <span aria-hidden="true">ⓘ</span>
              </button>

              {hasMenu && (
                <button
                  aria-label={`Opciones de ${channel.name}`}
                  className="channel-edit-button"
                  aria-haspopup="menu"
                  onClick={(event) => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    onOpenMenu(channel, event.currentTarget, bounds.left, bounds.bottom);
                  }}
                  title={`Opciones de ${channel.name}`}
                  type="button"
                >
                  <span aria-hidden="true">⋯</span>
                </button>
              )}
            </div>
            {/* Quienes estan conectados, en tiempo real, debajo del canal de voz */}
            {isVoice && (
              <VoiceParticipantList
                liveMuted={isActiveVoice ? voice.liveMuted : undefined}
                liveStreaming={isActiveVoice ? voice.liveStreaming : undefined}
                onWatchScreen={isActiveVoice ? voice.watchScreenShare : undefined}
                speaking={isActiveVoice ? voice.speaking : undefined}
                participants={voicePresence[channel.id] ?? []}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
