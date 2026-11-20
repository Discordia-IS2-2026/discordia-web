import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { connectionsApi } from '@discordia/core';
import type { ConnectionStatus, ConnectionsResponse } from '@discordia/core';

import { ACCOUNT_SECURITY_PATH } from '../../routes/paths';
import { Icon } from '../../ui/Icon';

const PROVIDER_LABEL = { spotify: 'Spotify' } as const;

const STATUS_TEXT: Record<ConnectionStatus, string | null> = {
  active: null,
  needs_reauth: 'Hay que volver a conectar',
  error: 'Con problemas',
};

interface ProfileConnectionsProps {
  /** Se llama al ir a Seguridad (el perfil es un modal y se cierra). */
  onNavigate: () => void;
}

/** Perfil > Acerca de mí > Conexiones: resumen de las cuentas vinculadas. */
export function ProfileConnections({ onNavigate }: ProfileConnectionsProps) {
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    connectionsApi
      .list()
      .then((response) => alive && setData(response))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const manageLink = (label: string) => (
    <Link
      className="text-xs font-semibold text-primary-400 hover:underline"
      onClick={onNavigate}
      to={ACCOUNT_SECURITY_PATH}
    >
      {label}
    </Link>
  );

  let body;
  if (failed) {
    body = <p className="mt-2 text-xs text-fg-faint">No pudimos cargar tus conexiones.</p>;
  } else if (!data) {
    body = <p className="mt-2 text-xs text-fg-faint">Cargando…</p>;
  } else if (data.connections.length > 0) {
    body = (
      <ul className="mt-2 space-y-2" data-profile-connections="">
        {data.connections.map((connection) => {
          const status = STATUS_TEXT[connection.status];
          return (
            <li
              className="flex items-center gap-3 text-sm text-fg-secondary"
              data-connection={connection.provider}
              key={connection.provider}
            >
              <Icon className="text-success-400" name="music" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{PROVIDER_LABEL[connection.provider]}</span>
                {connection.display_name && (
                  <span className="block truncate text-xs text-fg-subtle">
                    {connection.display_name}
                  </span>
                )}
                {status && <span className="block text-xs text-danger-400">{status}</span>}
              </span>
              {manageLink('Administrar')}
            </li>
          );
        })}
      </ul>
    );
  } else if (data.spotify_enabled) {
    body = (
      <p className="mt-2 flex items-center justify-between gap-3 text-xs text-fg-faint">
        No vinculaste ninguna cuenta. {manageLink('Conectar Spotify')}
      </p>
    );
  } else {
    body = (
      <p className="mt-2 text-xs text-fg-faint">Vincular cuentas todavía no está disponible.</p>
    );
  }

  return (
    <div className="mt-4 border-t border-white/5 pt-4">
      <p className="text-xs text-fg-subtle">Conexiones</p>
      {body}
    </div>
  );
}
