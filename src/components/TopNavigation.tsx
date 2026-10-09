import { NavLink, useMatch } from 'react-router-dom';

interface TopNavigationProps {
  serverName?: string;
  isMembersOpen?: boolean;
  onToggleMembers?: () => void;
  onOpenOwnershipTransfers: () => void;
}

export function TopNavigation({
  serverName,
  isMembersOpen,
  onToggleMembers,
  onOpenOwnershipTransfers,
}: TopNavigationProps) {
  const isDirectMessages = Boolean(useMatch('/messages/*'));
  return (
    <header className="top-navigation">
      <div className="channel-heading">
        <span aria-hidden="true">{isDirectMessages ? '@' : '#'}</span>
        <strong>
          {isDirectMessages ? 'Mensajes directos' : serverName ? 'general' : 'servers'}
        </strong>
        <span className="channel-topic">
          {isDirectMessages
            ? 'Conversaciones privadas'
            : serverName
              ? `${serverName} · Team-wide conversation`
              : 'Find your community'}
        </span>
      </div>

      <nav className="top-tabs" aria-label="Primary">
        <NavLink className={`top-tab${!isDirectMessages ? ' active' : ''}`} to="/app">
          <span aria-hidden="true">▣</span> Servers
        </NavLink>
        <NavLink className={`top-tab${isDirectMessages ? ' active' : ''}`} to="/messages">
          <span aria-hidden="true">▤</span> Messages
        </NavLink>
      </nav>

      <div className="top-tools">
        {!isDirectMessages && (
          <label className="search-field">
            <span className="visually-hidden">Search channels</span>
            <input placeholder="Search channels..." type="search" />
            <span aria-hidden="true">⌕</span>
          </label>
        )}
        {onToggleMembers && (
          <button
            aria-controls="server-members-sidebar"
            aria-expanded={isMembersOpen}
            aria-label={isMembersOpen ? 'Ocultar miembros' : 'Mostrar miembros'}
            className="icon-button members-toggle"
            onClick={onToggleMembers}
            title={isMembersOpen ? 'Ocultar miembros' : 'Mostrar miembros'}
            type="button"
          >
            <span aria-hidden="true">♟</span>
          </button>
        )}
        <button
          aria-label="Transferencias pendientes"
          className="icon-button ownership-transfers-toggle"
          onClick={onOpenOwnershipTransfers}
          title="Transferencias pendientes"
          type="button"
        >
          <span aria-hidden="true">⇄</span>
        </button>
        <button aria-label="Notifications" className="icon-button" type="button">
          ♢
        </button>
        <button aria-label="Help" className="icon-button" type="button">
          ?
        </button>
      </div>
    </header>
  );
}
