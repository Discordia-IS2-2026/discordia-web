import { useState } from 'react';
import { NavLink } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';
import type { Category, Channel, ChannelType, ServerSummary } from '../types/server';
import { ChannelTopicModal } from './ChannelTopicModal';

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
  onInvitePeople?: () => void;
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
  onInvitePeople,
}: ServerSidebarProps) {
  const { logout, user } = useAuth();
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
      onViewTopic={(channel) => setTopicChannelId(channel.id)}
      serverId={serverId}
    />
  );

  return (
    <aside className="server-sidebar">
      <div className="sidebar-title">
        <div>
          <span className="sidebar-kicker">Server</span>
          <strong>{server?.name ?? 'Your servers'}</strong>
        </div>
        <span aria-hidden="true">⌄</span>
      </div>

      <div className="sidebar-scroll">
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

            {!isLoading &&
              !error &&
              groups.map((group) => (
                <section className="sidebar-category" key={group.id ?? 'uncategorized'}>
                  <div className="category-heading">
                    <button
                      className="category-toggle"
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

      <div className="user-panel">
        <div className="user-avatar" aria-hidden="true">
          Y
          <span />
        </div>
        <div className="user-details">
          <strong>Demo user</strong>
          <span title={user?.id}>{user?.id.slice(0, 8)}</span>
        </div>
        <button className="logout-button" onClick={logout} title="Log out" type="button">
          ↪<span className="visually-hidden">Log out</span>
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
  serverId?: string;
  onEdit?: (channel: Channel) => void;
  onViewTopic: (channel: Channel) => void;
}

function ChannelGroup({ channels, serverId, onEdit, onViewTopic }: ChannelGroupProps) {
  return (
    <div className="channel-group">
      {channels.map((channel) => {
        const content = (
          <>
            <span
              className={`channel-symbol${channel.type === 'VOICE' ? ' voice-symbol' : ''}`}
              aria-hidden="true"
            >
              {channel.type === 'VOICE' ? '◖' : '#'}
            </span>
            {channel.name}
          </>
        );

        return (
          <div className="channel-row" key={channel.id}>
            {serverId ? (
              <NavLink
                className={({ isActive }) => `channel-item${isActive ? ' selected' : ''}`}
                title={channel.topic ?? undefined}
                to={`/servers/${serverId}/channels/${channel.id}`}
              >
                {content}
              </NavLink>
            ) : (
              <button className="channel-item" title={channel.topic ?? undefined} type="button">
                {content}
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
        );
      })}
    </div>
  );
}
