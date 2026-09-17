import { NavLink } from 'react-router-dom';

import type { Server } from '../types/server';

interface ServerRailProps {
  servers: Server[];
  onCreateServer: () => void;
}

function getServerInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

export function ServerRail({ servers, onCreateServer }: ServerRailProps) {
  return (
    <aside className="server-rail" aria-label="Servers">
      <NavLink className="rail-home" to="/app" aria-label="Discordia home">
        <span aria-hidden="true">D</span>
      </NavLink>
      <div className="rail-divider" />
      <nav className="server-list" aria-label="Your servers">
        {servers.map((server) => (
          <NavLink
            className={({ isActive }) => `server-button${isActive ? ' active' : ''}`}
            key={server.id}
            title={server.name}
            to={`/servers/${server.id}`}
          >
            {server.iconUrl ? (
              <img alt="" src={server.iconUrl} />
            ) : (
              <span aria-hidden="true">{getServerInitials(server.name)}</span>
            )}
            <span className="visually-hidden">{server.name}</span>
          </NavLink>
        ))}
      </nav>
      <button
        className="create-server-rail-button"
        onClick={onCreateServer}
        title="Create a server"
        type="button"
      >
        <span aria-hidden="true">+</span>
        <span className="visually-hidden">Create a server</span>
      </button>
    </aside>
  );
}
