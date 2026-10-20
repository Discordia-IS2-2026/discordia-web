import { NavLink } from 'react-router-dom';

import { useUnread } from '@discordia/core';
import type { ServerSummary } from '@discordia/core';

import { MentionBadge } from './MentionBadge';
import { unreadMessagesLabel } from './mentionCount';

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

export function ServerRail({
  servers,
  isLoading,
  error,
  onCreateServer,
  onRetry,
}: ServerRailProps) {
  const { unreadServerIds, serverMentionCount, totalDirectUnreadCount } = useUnread();
  const directsLabel =
    totalDirectUnreadCount > 0
      ? `Mensajes directos, ${unreadMessagesLabel(totalDirectUnreadCount)}`
      : 'Mensajes directos';

  return (
    <aside className="server-rail" aria-label="Servidores">
      <NavLink className="rail-home" to="/app" aria-label="Inicio de Discordia">
        <span aria-hidden="true">D</span>
      </NavLink>
      <div className="rail-divider" />
      <NavLink className="server-button" to="/messages" aria-label={directsLabel} title={directsLabel}>
        <span aria-hidden="true">✉</span>
        <MentionBadge
          className="server-mention-badge"
          count={totalDirectUnreadCount}
          label={unreadMessagesLabel}
        />
      </NavLink>
      <nav className="server-list" aria-label="Tus servidores">
        {isLoading && servers.length === 0 && (
          <span aria-label="Cargando servidores" className="rail-status rail-spinner" role="status" />
        )}
        {error && servers.length === 0 && (
          <button
            aria-label={`No se pudieron cargar los servidores: ${error}. Reintentar`}
            className="rail-status rail-error"
            onClick={onRetry}
            title={`${error} Haz clic para reintentar.`}
            type="button"
          >
            !
          </button>
        )}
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
            {unreadServerIds.has(server.id) && (
              <span aria-label="tiene mensajes sin leer" className="unread-badge" role="img" />
            )}
            <MentionBadge className="server-mention-badge" count={serverMentionCount(server.id)} />
          </NavLink>
        ))}
      </nav>
      <button
        className="create-server-rail-button"
        onClick={onCreateServer}
        title="Crear un servidor"
        type="button"
      >
        <span aria-hidden="true">+</span>
        <span className="visually-hidden">Crear un servidor</span>
      </button>
    </aside>
  );
}
