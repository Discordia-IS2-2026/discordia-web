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
          <p className="section-kicker">Centro de la comunidad</p>
          <h1>Tus servidores</h1>
          <p>Crea un espacio para cada grupo, proyecto o comunidad a la que perteneces.</p>
        </div>
        <div className="overview-actions">
          <button className="secondary-button" onClick={openJoinServer} type="button">
            Unirse a un servidor
          </button>
          <button
            className="primary-button create-overview-button"
            onClick={openCreateServer}
            type="button"
          >
            <span aria-hidden="true">+</span> Crear servidor
          </button>
        </div>
      </div>

      {serversError && (
        <div className="content-error" role="alert">
          <div>
            <strong>No pudimos cargar tus servidores</strong>
            <span>{serversError}</span>
          </div>
          <button className="secondary-button" onClick={() => void reloadServers()} type="button">
            Inténtalo de nuevo
          </button>
        </div>
      )}

      {isServersLoading && servers.length === 0 ? (
        <div className="content-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          Cargando tus servidores...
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
                  <p>Servidor abierto · Listo para explorar</p>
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
          <h2>Crea tu primera comunidad</h2>
          <p>Tus servidores aparecerán aquí. Crea uno para empezar las conversaciones.</p>
          <div className="empty-server-actions">
            <button className="secondary-button" onClick={openJoinServer} type="button">
              Unirse a un servidor
            </button>
            <button className="primary-button" onClick={openCreateServer} type="button">
              Crear un servidor
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
