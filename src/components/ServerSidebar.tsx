import { useAuth } from '../hooks/useAuth';
import type { Server } from '../types/server';

interface ServerSidebarProps {
  server?: Pick<Server, 'name'>;
}

const textChannels = ['general', 'announcements'];

export function ServerSidebar({ server }: ServerSidebarProps) {
  const { logout, user } = useAuth();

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
        <button className="sidebar-action" type="button">
          <span aria-hidden="true">◉</span>
          Server Guide
        </button>
        <button className="sidebar-action" type="button">
          <span aria-hidden="true">☷</span>
          Channels &amp; Roles
        </button>

        <div className="channel-group">
          <div className="channel-group-heading">
            <span>Text channels</span>
            <span aria-hidden="true">+</span>
          </div>
          {textChannels.map((channel, index) => (
            <button
              className={`channel-item${index === 0 ? ' selected' : ''}`}
              key={channel}
              type="button"
            >
              <span className="channel-symbol" aria-hidden="true">
                #
              </span>
              {channel}
              {channel === 'announcements' && <span className="channel-dot" aria-hidden="true" />}
            </button>
          ))}
        </div>

        <div className="channel-group">
          <div className="channel-group-heading">
            <span>Voice channels</span>
            <span aria-hidden="true">+</span>
          </div>
          <button className="channel-item" type="button">
            <span className="channel-symbol voice-symbol" aria-hidden="true">
              ◖
            </span>
            Lounge
          </button>
        </div>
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
    </aside>
  );
}
