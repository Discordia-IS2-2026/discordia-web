import { NavLink } from 'react-router-dom';

import { useAppShell } from '../hooks/useAppShell';

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

export function AppPage() {
  const {
    servers,
    isServersLoading,
    serversError,
    openCreateServer,
    openJoinServer,
    reloadServers,
  } = useAppShell();

  return (
    <div className="servers-overview">
      <div className="overview-heading">
        <div>
          <p className="section-kicker">Community hub</p>
          <h1>Your servers</h1>
          <p>Create a space for every group, project, or community you belong to.</p>
        </div>
        <div className="overview-actions">
          <button className="secondary-button" onClick={openJoinServer} type="button">
            Join server
          </button>
          <button
            className="primary-button create-overview-button"
            onClick={openCreateServer}
            type="button"
          >
            <span aria-hidden="true">+</span> Create server
          </button>
        </div>
      </div>

      {serversError && (
        <div className="content-error" role="alert">
          <div>
            <strong>We could not load your servers</strong>
            <span>{serversError}</span>
          </div>
          <button className="secondary-button" onClick={() => void reloadServers()} type="button">
            Try again
          </button>
        </div>
      )}

      {isServersLoading && servers.length === 0 ? (
        <div className="content-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading your servers...
        </div>
      ) : servers.length > 0 ? (
        <div className="server-card-grid">
          {servers.map((server) =>
            server.status === 'suspended' ? (
              <div
                aria-disabled="true"
                className="server-card server-card-suspended"
                key={server.id}
              >
                <div className="server-card-cover" />
                <div className="server-card-avatar">{getInitials(server.name)}</div>
                <div className="server-card-content">
                  <h2>{server.name}</h2>
                  <p>Suspendido por el staff de Discordia</p>
                </div>
              </div>
            ) : (
              <NavLink className="server-card" key={server.id} to={`/servers/${server.id}`}>
                <div className="server-card-cover" />
                <div className="server-card-avatar">{getInitials(server.name)}</div>
                <div className="server-card-content">
                  <h2>{server.name}</h2>
                  <p>Open server · Ready to explore</p>
                </div>
              </NavLink>
            ),
          )}
        </div>
      ) : !serversError ? (
        <section className="empty-servers">
          <div className="empty-servers-art" aria-hidden="true">
            <span>#</span>
            <span>⌁</span>
            <span>✦</span>
          </div>
          <h2>Build your first community</h2>
          <p>Your servers will appear here. Create one to get conversations started.</p>
          <div className="empty-server-actions">
            <button className="secondary-button" onClick={openJoinServer} type="button">
              Join a server
            </button>
            <button className="primary-button" onClick={openCreateServer} type="button">
              Create a server
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
