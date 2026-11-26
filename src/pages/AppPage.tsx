import { Navigate, NavLink } from 'react-router-dom';
import { useEffect, useState } from 'react';

import { useAppShell } from '../hooks/useAppShell';
import { forgetInviteAfterLogin, pendingInviteAfterLogin } from '../routes/returnAfterLogin';

import type { ServerSummary } from '@discordia/core';
import { initialsOf } from '../ui/avatarTone';

/** Portada (banner) y avatar (ícono) de la card; sin imágenes, el degradado y las iniciales. */
function ServerCardArt({ server }: { server: ServerSummary }) {
  return (
    <>
      <div className="server-card-cover">
        {server.bannerUrl && <img alt="" src={server.bannerUrl} />}
      </div>
      <div className="server-card-avatar">
        {server.iconUrl ? <img alt="" src={server.iconUrl} /> : getInitials(server.name)}
      </div>
    </>
  );
}

/** Iniciales del servidor; un nombre con emoji ("🎨 Design Club") usa el emoji entero. */
const getInitials = (name: string) => initialsOf(name, 2);

export function AppPage() {
  // Se lee una sola vez: si el login empezó en un link de invitación, se vuelve ahí.
  const [pendingInvite] = useState(pendingInviteAfterLogin);
  useEffect(forgetInviteAfterLogin, []);
  const {
    servers,
    isServersLoading,
    serversError,
    openCreateServer,
    openJoinServer,
    reloadServers,
  } = useAppShell();

  if (pendingInvite) return <Navigate replace to={pendingInvite} />;

  return (
    // El shell no scrollea (h-dvh, overflow-hidden): con muchos servidores la
    // página scrollea sola, con la barra al borde de la ventana y no de la columna.
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="servers-overview-scroll">
      <div className="servers-overview">
        <div className="overview-heading">
          <div>
            <p className="section-kicker">Centro de la comunidad</p>
            <h1>Tus servidores</h1>
            <p>Crea un espacio para cada grupo, proyecto o comunidad a la que perteneces.</p>
          </div>
          <div className="overview-actions">
            <NavLink className="secondary-button text-center" to="/status">
              Estado de la plataforma
            </NavLink>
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
                  <ServerCardArt server={server} />
                  <div className="server-card-content">
                    <h2>{server.name}</h2>
                    <p>Suspendido por el staff de Discordia</p>
                  </div>
                </div>
              ) : (
                <NavLink className="server-card" key={server.id} to={`/servers/${server.id}`}>
                  <ServerCardArt server={server} />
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
    </div>
  );
}
