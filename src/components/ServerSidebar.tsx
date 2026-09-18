import { useAuth } from '../hooks/useAuth';
import type { Channel, ChannelType, ServerSummary } from '../types/server';

interface ServerSidebarProps {
  server?: Pick<ServerSummary, 'name'>;
  channels: Channel[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreateChannel: (type: ChannelType) => void;
  onEditChannel?: (channel: Channel) => void;
  onInvitePeople?: () => void;
}

export function ServerSidebar({
  server,
  channels,
  isLoading,
  error,
  onRetry,
  onCreateChannel,
  onEditChannel,
  onInvitePeople,
}: ServerSidebarProps) {
  const { logout, user } = useAuth();
  const textChannels = channels.filter((channel) => channel.type === 'TEXT');
  const voiceChannels = channels.filter((channel) => channel.type === 'VOICE');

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

            {isLoading && channels.length === 0 && (
              <div className="sidebar-load-state" role="status">
                <span className="spinner" aria-hidden="true" />
                Loading channels...
              </div>
            )}

            {error && (
              <div className="sidebar-error" role="alert">
                <strong>Channels unavailable</strong>
                <span>{error}</span>
                <button onClick={onRetry} type="button">
                  Try again
                </button>
              </div>
            )}

            {!isLoading && !error && channels.length === 0 && (
              <div className="sidebar-empty-state">This server does not have any channels yet.</div>
            )}

            <ChannelGroup
              channels={textChannels}
              isLoading={isLoading}
              label="Text channels"
              onEdit={onEditChannel}
              onCreate={() => onCreateChannel('TEXT')}
              type="TEXT"
            />
            <ChannelGroup
              channels={voiceChannels}
              isLoading={isLoading}
              label="Voice channels"
              onEdit={onEditChannel}
              onCreate={() => onCreateChannel('VOICE')}
              type="VOICE"
            />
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
            <strong>{user?.name}</strong>
            <span title={user?.email}>{user?.email}</span>
        </div>
        <button className="logout-button" onClick={logout} title="Log out" type="button">
          ↪<span className="visually-hidden">Log out</span>
        </button>
      </div>
    </aside>
  );
}

interface ChannelGroupProps {
  channels: Channel[];
  label: string;
  type: Channel['type'];
  isLoading: boolean;
  onCreate: () => void;
  onEdit?: (channel: Channel) => void;
}

function ChannelGroup({ channels, label, type, isLoading, onCreate, onEdit }: ChannelGroupProps) {
  return (
    <div className="channel-group">
      <div className="channel-group-heading">
        <span>{label}</span>
        <button
          aria-label={`Create ${type === 'TEXT' ? 'text' : 'voice'} channel`}
          className="channel-add-button"
          disabled={isLoading}
          onClick={onCreate}
          title={`Create ${type === 'TEXT' ? 'text' : 'voice'} channel`}
          type="button"
        >
          +
        </button>
      </div>
      {channels.map((channel, index) => (
        <div className="channel-row" key={channel.id}>
          <button
            className={`channel-item${type === 'TEXT' && index === 0 ? ' selected' : ''}`}
            key={channel.id}
            title={channel.topic ?? undefined}
            type="button"
          >
            <span
              className={`channel-symbol${type === 'VOICE' ? ' voice-symbol' : ''}`}
              aria-hidden="true"
            >
              {type === 'VOICE' ? '◖' : '#'}
            </span>
            {channel.name}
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
      ))}
    </div>
  );
}
