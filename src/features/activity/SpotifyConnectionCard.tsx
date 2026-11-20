import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  connectionsApi,
  getUserErrorMessage,
  parseSpotifyCallbackResult,
  spotifyCallbackMessage,
} from '@discordia/core';
import type { ConnectionStatus, UserConnection } from '@discordia/core';

import { ConfirmDialog } from '../../ui/ConfirmDialog';

type LoadState = 'loading' | 'ready' | 'error' | 'disabled';

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  active: 'Conectada',
  needs_reauth: 'Hay que volver a conectar',
  error: 'Con problemas',
};

const STATUS_HELP: Partial<Record<ConnectionStatus, string>> = {
  needs_reauth:
    'Spotify dejó de darnos permiso para ver lo que escuchás. Volvé a conectar tu cuenta.',
  error:
    'Spotify rechazó tu cuenta. Si la app de Discordia está en modo desarrollo, tu usuario de Spotify tiene que estar habilitado en ella.',
};

/** Navegación fuera de la app (inyectable en tests: jsdom no navega). */
export interface SpotifyConnectionCardProps {
  redirect?: (url: string) => void;
}

/**
 * Cuentas vinculadas > Spotify: conectar, mostrar u ocultar lo que escuchás y
 * desconectar. Si el servidor no tiene Spotify configurado, no se muestra nada.
 */
export function SpotifyConnectionCard({
  redirect = (url) => window.location.assign(url),
}: SpotifyConnectionCardProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<UserConnection | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'connect' | 'toggle' | 'disconnect' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const requestId = useRef(0);

  // Vuelta del OAuth: users redirige a /settings/security?spotify=<resultado>. Se muestra
  // el aviso una vez y se limpia la URL (un F5 no lo repite).
  const callbackResult = parseSpotifyCallbackResult(searchParams.get('spotify'));
  useEffect(() => {
    if (!callbackResult) return;
    setNotice(spotifyCallbackMessage(callbackResult));
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('spotify');
        return next;
      },
      { replace: true },
    );
  }, [callbackResult, setSearchParams]);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoadState('loading');
    setLoadError(null);
    try {
      const response = await connectionsApi.list();
      if (current !== requestId.current) return;
      setConnection(response.connections.find((item) => item.provider === 'spotify') ?? null);
      setLoadState(response.spotify_enabled ? 'ready' : 'disabled');
    } catch (caughtError) {
      if (current !== requestId.current) return;
      setLoadError(getUserErrorMessage(caughtError, 'No pudimos cargar tus conexiones.'));
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  async function connect() {
    setBusy('connect');
    setActionError(null);
    try {
      const { authorize_url } = await connectionsApi.startSpotify();
      redirect(authorize_url);
    } catch (caughtError) {
      setActionError(
        getUserErrorMessage(caughtError, 'No pudimos iniciar la conexión con Spotify.'),
      );
      setBusy(null);
    }
  }

  async function toggleShowActivity() {
    if (!connection) return;
    setBusy('toggle');
    setActionError(null);
    setNotice(null);
    try {
      setConnection(await connectionsApi.setSpotifyShowActivity(!connection.show_activity));
    } catch (caughtError) {
      setActionError(getUserErrorMessage(caughtError, 'No pudimos guardar el cambio.'));
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    setBusy('disconnect');
    setActionError(null);
    try {
      await connectionsApi.disconnectSpotify();
      setConnection(null);
      setConfirmDisconnect(false);
      setNotice('Desconectaste tu cuenta de Spotify.');
    } catch (caughtError) {
      setActionError(getUserErrorMessage(caughtError, 'No pudimos desconectar Spotify.'));
    } finally {
      setBusy(null);
    }
  }

  if (loadState === 'disabled') return null;

  const isOn = connection?.show_activity === true;
  const help = connection ? STATUS_HELP[connection.status] : undefined;

  return (
    <section
      aria-labelledby="spotify-connection-title"
      className="security-card"
      data-connection="spotify"
    >
      <div className="security-card-heading">
        <h2 id="spotify-connection-title">Spotify</h2>
        {loadState === 'ready' && (
          <span
            className={`security-status${connection?.status === 'active' ? ' is-enabled' : ''}`}
          >
            {connection ? STATUS_TEXT[connection.status] : 'Sin conectar'}
          </span>
        )}
      </div>
      <p>
        Mostrá en tu perfil y en la lista de miembros lo que estás escuchando. No se muestra
        mientras estés invisible.
      </p>

      {loadState === 'loading' && <p role="status">Cargando…</p>}

      {loadState === 'error' && (
        <div className="two-factor-error">
          <p className="form-error" role="alert">
            {loadError}
          </p>
          <button className="secondary-button" onClick={() => void load()} type="button">
            Reintentar
          </button>
        </div>
      )}

      {loadState === 'ready' && connection && (
        <>
          {connection.display_name && (
            <p>
              Cuenta: <strong>{connection.display_name}</strong>
            </p>
          )}
          {help && (
            <p className="form-error" role="alert">
              {help}
            </p>
          )}
          <div className="push-toggle-row">
            <span className="push-toggle-label" id="spotify-show-activity-label">
              Mostrar lo que escucho
            </span>
            <button
              aria-checked={isOn}
              aria-labelledby="spotify-show-activity-label"
              className={`push-toggle-switch${isOn ? ' on' : ''}`}
              disabled={busy !== null}
              onClick={() => void toggleShowActivity()}
              role="switch"
              type="button"
            >
              <span aria-hidden="true" className="push-toggle-knob" />
            </button>
          </div>
        </>
      )}

      {loadState === 'ready' && (
        <div className="security-card-actions">
          {(!connection || connection.status !== 'active') && (
            <button
              className="primary-button"
              disabled={busy !== null}
              onClick={() => void connect()}
              type="button"
            >
              {busy === 'connect'
                ? 'Abriendo Spotify…'
                : connection
                  ? 'Volver a conectar'
                  : 'Conectar Spotify'}
            </button>
          )}
          {connection && (
            <button
              className="danger-button"
              disabled={busy !== null}
              onClick={() => {
                setActionError(null);
                setConfirmDisconnect(true);
              }}
              type="button"
            >
              Desconectar
            </button>
          )}
        </div>
      )}

      {actionError && !confirmDisconnect && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}

      {notice && (
        <p className="security-notice" role="status">
          {notice}
        </p>
      )}

      {confirmDisconnect && (
        <ConfirmDialog
          confirmLabel="Desconectar"
          description="Vamos a dejar de mostrar lo que escuchás y a borrar la conexión. El acceso de Discordia también lo podés quitar desde tu cuenta de Spotify."
          error={actionError}
          icon="music"
          onClose={() => setConfirmDisconnect(false)}
          onConfirm={() => void disconnect()}
          pending={busy === 'disconnect'}
          pendingLabel="Desconectando…"
          title="¿Desconectar Spotify?"
        />
      )}
    </section>
  );
}
