interface TopNavigationProps {
  serverName?: string;
  isMembersOpen?: boolean;
  onToggleMembers?: () => void;
  onOpenOwnershipTransfers: () => void;
  /** Avisos de mención sin descartar, para el badge de la campana. */
  mentionCount?: number;
}

export function TopNavigation({
  serverName,
  isMembersOpen,
  onToggleMembers,
  onOpenOwnershipTransfers,
  mentionCount = 0,
}: TopNavigationProps) {
  return (
    <header className="top-navigation">
      <div className="channel-heading">
        <span aria-hidden="true">#</span>
        <strong>{serverName ? 'general' : 'servers'}</strong>
        <span className="channel-topic">
          {serverName ? `${serverName} · Team-wide conversation` : 'Find your community'}
        </span>
      </div>

      <nav className="top-tabs" aria-label="Primary">
        <button className="top-tab active" type="button">
          <span aria-hidden="true">▣</span> Servers
        </button>
        <button className="top-tab" type="button">
          <span aria-hidden="true">▤</span> Messages
        </button>
      </nav>

      <div className="top-tools">
        <label className="search-field">
          <span className="visually-hidden">Search channels</span>
          <input placeholder="Search channels..." type="search" />
          <span aria-hidden="true">⌕</span>
        </label>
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
        <button
          aria-label={
            mentionCount > 0 ? `Notificaciones (${mentionCount} sin leer)` : 'Notificaciones'
          }
          className="icon-button"
          type="button"
        >
          ♢
          {mentionCount > 0 && (
            <span className="mention-badge">{mentionCount > 9 ? '9+' : mentionCount}</span>
          )}
        </button>
        <button aria-label="Help" className="icon-button" type="button">
          ?
        </button>
      </div>
    </header>
  );
}
