import { useState } from 'react';
import type { FocusEvent, MouseEvent } from 'react';
import { NavLink } from 'react-router-dom';

import { useUnread } from '@discordia/core';
import type { ServerSummary } from '@discordia/core';

interface ServerRailProps {
  servers: ServerSummary[];
  isLoading: boolean;
  error: string | null;
  onCreateServer: () => void;
  onRetry: () => void;
}

function getServerInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

const SUSPENDED_TOOLTIP_ID = 'server-rail-suspended-tooltip';

interface RailTooltip {
  text: string;
  top: number;
  left: number;
}

export function ServerRail({
  servers,
  isLoading,
  error,
  onCreateServer,
  onRetry,
}: ServerRailProps) {
  const { unreadServerIds } = useUnread();
  // El rail recorta lo que sobresale (overflow): el aviso va con position fixed,
  // calculado desde el ícono, para que se vea al costado como el resto de Discord.
  const [tooltip, setTooltip] = useState<RailTooltip | null>(null);
  const showTooltip = (text: string) => (event: MouseEvent | FocusEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ text, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };
  const hideTooltip = () => setTooltip(null);

  return (
    <aside className="server-rail" aria-label="Servers">
      <NavLink className="rail-home" to="/app" aria-label="Discordia home">
        <span aria-hidden="true">D</span>
      </NavLink>
      <div className="rail-divider" />
      <nav className="server-list" aria-label="Your servers">
        {isLoading && servers.length === 0 && (
          <span aria-label="Loading servers" className="rail-status rail-spinner" role="status" />
        )}
        {error && servers.length === 0 && (
          <button
            aria-label={`Could not load servers: ${error}. Retry`}
            className="rail-status rail-error"
            onClick={onRetry}
            title={`${error} Click to retry.`}
            type="button"
          >
            !
          </button>
        )}
        {servers.map((server) => {
          const icon = server.iconUrl ? (
            <img alt="" src={server.iconUrl} />
          ) : (
            <span aria-hidden="true">{getServerInitials(server.name)}</span>
          );
          // Suspendido: se ve en la lista pero no se puede entrar (todo responde 403).
          if (server.status === 'suspended') {
            return (
              <span
                aria-describedby={tooltip ? SUSPENDED_TOOLTIP_ID : undefined}
                aria-disabled="true"
                className="server-button server-button-suspended"
                key={server.id}
                onBlur={hideTooltip}
                onFocus={showTooltip(`${server.name} está suspendido por el staff de Discordia`)}
                onMouseEnter={showTooltip(
                  `${server.name} está suspendido por el staff de Discordia`,
                )}
                onMouseLeave={hideTooltip}
                tabIndex={0}
              >
                {icon}
                <span className="visually-hidden">{server.name} (suspendido)</span>
                <span aria-hidden="true" className="suspended-badge">
                  !
                </span>
              </span>
            );
          }
          return (
            <NavLink
              className={({ isActive }) => `server-button${isActive ? ' active' : ''}`}
              key={server.id}
              title={server.name}
              to={`/servers/${server.id}`}
            >
              {icon}
              <span className="visually-hidden">{server.name}</span>
              {unreadServerIds.has(server.id) && (
                <span aria-label="tiene mensajes sin leer" className="unread-badge" role="img" />
              )}
            </NavLink>
          );
        })}
      </nav>
      {tooltip && (
        <div
          className="rail-tooltip"
          id={SUSPENDED_TOOLTIP_ID}
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.text}
        </div>
      )}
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
