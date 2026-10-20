import { NavLink, useMatch, useSearchParams } from 'react-router-dom';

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
  const serverId = useMatch('/servers/:serverId/*')?.params.serverId;
  const [searchParams, setSearchParams] = useSearchParams();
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
          <form
            className="search-field"
            role="search"
            aria-label="Buscar mensajes en este servidor"
            onSubmit={(event) => {
              event.preventDefault();
              if (!serverId) return;
              const text = String(new FormData(event.currentTarget).get('q') ?? '').trim();
              const next = new URLSearchParams({ search: 'messages' });
              if (text) next.set('q', text);
              const authorId = searchParams.get('authorId');
              if (authorId) next.set('authorId', authorId);
              setSearchParams(next);
            }}
          >
            <label className="visually-hidden" htmlFor="server-message-search">
              Buscar mensajes
            </label>
            <input
              id="server-message-search"
              key={`${serverId ?? ''}:${searchParams.get('q') ?? ''}`}
              name="q"
              placeholder={serverId ? 'Buscar mensajes...' : 'Elegí un servidor para buscar'}
              type="search"
              maxLength={200}
              defaultValue={searchParams.get('q') ?? ''}
              disabled={!serverId}
            />
            <button
              type="submit"
              aria-label="Buscar mensajes o filtrar por autor"
              title="Buscar mensajes o filtrar por autor"
              disabled={!serverId}
            >
              <span aria-hidden="true">⌕</span>
            </button>
          </form>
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
