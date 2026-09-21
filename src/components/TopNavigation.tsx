interface TopNavigationProps {
  serverName?: string;
}

export function TopNavigation({ serverName }: TopNavigationProps) {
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
