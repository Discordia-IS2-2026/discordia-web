import { getUserErrorMessage } from '@discordia/core';
import { Fragment, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth, useUnread, useVoicePresence } from '@discordia/core';
import type {
  Category,
  Channel,
  ChannelType,
  ServerSummary,
  VoicePresenceState,
} from '@discordia/core';
import { ChannelTopicModal } from './ChannelTopicModal';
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
  server?: Pick<ServerSummary, 'name'>;
  serverId?: string;
  channels: Channel[];
  categories: Category[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreateChannel: (type: ChannelType, categoryId: string | null) => void;
  onCreateCategory?: () => void;
  onEditChannel?: (channel: Channel) => void;
  onMoveChannel?: (channel: Channel, categoryId: string | null, position?: number) => Promise<void>;
  onMoveCategory?: (category: Category, position: number) => Promise<void>;
  onInvitePeople?: () => void;
  onOpenSettings?: () => void;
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
  onMoveChannel,
  onMoveCategory,
  onInvitePeople,
  onOpenSettings,
}: ServerSidebarProps) {
  const { logout } = useAuth();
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
      setMoveError(getUserErrorMessage(error, 'Could not save the new order.'));
    } finally {
      movingRef.current = false;
      setIsMoving(false);
    }
  };
  const [topicChannelId, setTopicChannelId] = useState<string | null>(null);
  const topicChannel = channels.find((channel) => channel.id === topicChannelId);
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string | null>>(new Set());
  const groups = [
    { id: null, name: 'No category' },
    ...[...categories].sort(
      (first, second) => first.position - second.position || first.id.localeCompare(second.id),
    ),
  ];
  const renderChannels = (categoryId: string | null) => (
    <ChannelGroup
      channels={channels
        .filter((channel) => channel.categoryId === categoryId)
        .sort(
          (first, second) => first.position - second.position || first.id.localeCompare(second.id),
        )}
      onEdit={onEditChannel}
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
          label: `${edge === 'before' ? 'Before' : 'After'} #${channel.name}`,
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
      <div className="sidebar-title">
        <div>
          <span className="sidebar-kicker">Server</span>
          <strong>{server?.name ?? 'Your servers'}</strong>
        </div>
        <span aria-hidden="true">⌄</span>
      </div>

      <div className="sidebar-scroll">
        {server && onOpenSettings && (
          <button className="sidebar-action" onClick={onOpenSettings} type="button">
            <span aria-hidden="true">⚙</span> Server settings
          </button>
        )}
        {server ? (
          <>
            <button className="sidebar-action" type="button">
              <span aria-hidden="true">◉</span>
              Server Guide
            </button>
            <button className="sidebar-action" type="button">
              <span aria-hidden="true">☷</span>
              Channels &amp; Roles
            </button>
            {onInvitePeople && (
              <button
                className="sidebar-action invite-people-action"
                onClick={onInvitePeople}
                type="button"
              >
                <span aria-hidden="true">＋</span>
                Invite People
              </button>
            )}

            {onCreateCategory && (
              <button
                className="sidebar-action"
                disabled={isLoading || !!error}
                onClick={onCreateCategory}
                type="button"
              >
                <span aria-hidden="true">+</span> Create category
              </button>
            )}
            {isLoading && channels.length === 0 && (
              <div className="sidebar-load-state" role="status">
                <span className="spinner" aria-hidden="true" />
                Loading channels and categories...
              </div>
            )}

            {error && (
              <div className="sidebar-error" role="alert">
                <strong>Channels and categories unavailable</strong>
                <span>{error}</span>
                <button onClick={onRetry} type="button">
                  Try again
                </button>
              </div>
            )}

            {!isLoading && !error && channels.length === 0 && (
              <div className="sidebar-empty-state">This server does not have any channels yet.</div>
            )}
            {(draggedChannel || draggedCategory) && (
              <div className="reorder-preview" role="status" aria-live="polite">
                <strong>
                  Moving {draggedChannel ? `#${draggedChannel.name}` : draggedCategory?.name}
                </strong>
                <span>{dropHint?.label ?? 'Drag to a new position'}</span>
              </div>
            )}
            {isMoving && <p role="status">Saving order...</p>}
            {moveError && (
              <p className="form-error" role="alert">
                {moveError}
              </p>
            )}

            {!isLoading &&
              !error &&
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
                        label: `${edge === 'before' ? 'Before' : 'After'} ${target.name}`,
                      });
                    } else {
                      setDropHint({
                        kind: 'append',
                        id: group.id,
                        edge: 'after',
                        label: `At the end of ${group.name}`,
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
                          ? 'Drag to reorder category; click to collapse'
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
                    {onEditChannel && (
                      <button
                        className="channel-add-button"
                        aria-label={`Create channel in ${group.name}`}
                        title={`Create channel in ${group.name}`}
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
                      <p className="category-empty-state">No channels yet.</p>
                    )}
                  </div>
                </section>
              ))}
          </>
        ) : (
          <div className="sidebar-empty-state sidebar-home-state">
            Select a server from the rail or create a new one to see its channels.
          </div>
        )}
      </div>

      {/* Panel de voz conectada (mute / salir). */}
      <VoiceBar />

      <div className="user-panel">
        <UserProfileMenu />
        <button className="logout-button" onClick={logout} title="Log out" type="button">
          <svg
            aria-hidden="true"
            fill="none"
            height="18"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
            width="18"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" x2="9" y1="12" y2="12" />
          </svg>
          <span className="visually-hidden">Log out</span>
        </button>
      </div>
      {topicChannel && (
        <ChannelTopicModal channel={topicChannel} onClose={() => setTopicChannelId(null)} />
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
  onEdit?: (channel: Channel) => void;
  onViewTopic: (channel: Channel) => void;
  voicePresence: VoicePresenceState;
}

function ChannelGroup({
  channels,
  onEdit,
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
}: ChannelGroupProps) {
  const { isChannelUnread } = useUnread();
  const voice = useVoice();

  return (
    <div className="channel-group">
      {channels.map((channel) => {
        // isChannelUnread ya excluye el canal abierto en ChannelView; `selected`
        // cubre además el instante antes de que la vista lo registre.
        const unread = isChannelUnread(channel.id);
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
                  void voice.join({ id: channel.id, name: channel.name, serverId: channel.serverId })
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
              aria-label={`View topic for ${channel.name}`}
              className="channel-topic-button"
              onClick={() => onViewTopic(channel)}
              title="View channel topic"
              type="button"
            >
              <span aria-hidden="true">ⓘ</span>
            </button>

            {onEdit && (
              <button
                aria-label={`Edit ${channel.name}`}
                className="channel-edit-button"
                onClick={() => onEdit(channel)}
                title={`Edit ${channel.name}`}
                type="button"
              >
                <span aria-hidden="true">✎</span>
              </button>
            )}
          </div>
          {/* Quienes estan conectados, en tiempo real, debajo del canal de voz */}
          {isVoice && (
            <VoiceParticipantList
              liveMuted={isActiveVoice ? voice.liveMuted : undefined}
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
