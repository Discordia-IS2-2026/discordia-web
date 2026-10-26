import { useState } from 'react';
import type { FocusEvent, MouseEvent } from 'react';
import { NavLink } from 'react-router-dom';

import { useNotificationSettings, useUnread } from '@discordia/core';
import type { ServerSummary } from '@discordia/core';

import { BellOffIcon } from './BellOffIcon';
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
  const { unreadServerIds, serverMentionCount, totalDirectUnreadCount } = useUnread();
  const { serverSetting } = useNotificationSettings();
  const directsLabel =
    totalDirectUnreadCount > 0
      ? `Mensajes directos, ${unreadMessagesLabel(totalDirectUnreadCount)}`
      : 'Mensajes directos';
  // El rail recorta lo que sobresale (overflow): el aviso va con position fixed,
  // calculado desde el ícono, para que se vea al costado como el resto de Discord.
  const [tooltip, setTooltip] = useState<RailTooltip | null>(null);
  const showTooltip = (text: string) => (event: MouseEvent | FocusEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ text, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };
  const hideTooltip = () => setTooltip(null);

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
          // Silenciado: solo el badge de la campana; el ícono del servidor no cambia.
          const muted = serverSetting(server.id)?.muted ?? false;
          return (
            <NavLink
              className={({ isActive }) => `server-button${isActive ? ' active' : ''}`}
              key={server.id}
              title={muted ? `${server.name} (silenciado)` : server.name}
              to={`/servers/${server.id}`}
            >
              {icon}
              <span className="visually-hidden">{server.name}</span>
              {muted && (
                <span aria-label="Silenciado" className="server-muted-badge" role="img">
                  <BellOffIcon size={10} />
                </span>
              )}
              {unreadServerIds.has(server.id) && (
                <span aria-label="tiene mensajes sin leer" className="unread-badge" role="img" />
              )}
              <MentionBadge className="server-mention-badge" count={serverMentionCount(server.id)} />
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
        title="Crear un servidor"
        type="button"
      >
        <span aria-hidden="true">+</span>
        <span className="visually-hidden">Crear un servidor</span>
      </button>
    </aside>
  );
}
