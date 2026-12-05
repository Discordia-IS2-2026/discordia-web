import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { getUserErrorMessage } from '@discordia/core';

import { ApiError } from '@discordia/core';
import { invitesApi } from '@discordia/core';
import {
  BANNED_FROM_SERVER_MESSAGE,
  BANNED_FROM_SERVER_TITLE,
} from '../components/banErrorMessages';
import { useAppShell } from '../hooks/useAppShell';
import { HOME_PATH } from '../routes/paths';
import type { InvitePreview } from '@discordia/core';

type InviteErrorKind = 'invalid' | 'banned' | 'generic';

interface InviteErrorState {
  kind: InviteErrorKind;
  message: string;
}

function getInviteError(error: unknown): InviteErrorState {
  if (error instanceof ApiError && error.status === 404) {
    return {
      kind: 'invalid',
      message: 'Esta invitación no es válida, expiró, fue revocada o ya no está disponible.',
    };
  }

  if (error instanceof ApiError && error.status === 403) {
    return {
      kind: 'banned',
      message: BANNED_FROM_SERVER_MESSAGE,
    };
  }

  return {
    kind: 'generic',
    message: getUserErrorMessage(error, 'Algo salió mal. Inténtalo de nuevo.'),
  };
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

export function InvitePage() {
  const { code } = useParams();
  const { reloadServers } = useAppShell();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [previewError, setPreviewError] = useState<InviteErrorState | null>(null);
  const [joinError, setJoinError] = useState<InviteErrorState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPreview() {
      setIsLoading(true);
      setPreview(null);
      setPreviewError(null);
      setJoinError(null);

      if (!code) {
        setPreviewError(getInviteError(new ApiError('Falta el código de invitación.', 404, null)));
        setIsLoading(false);
        return;
      }

      try {
        setPreview(await invitesApi.preview(code, controller.signal));
      } catch (error) {
        if (!controller.signal.aborted) setPreviewError(getInviteError(error));
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadPreview();
    return () => controller.abort();
  }, [code, reloadKey]);

  return (
    <div className="invite-view">
      {isLoading && (
        <div className="invite-state-card" role="status">
          <span className="spinner invite-spinner" aria-hidden="true" />
          <h1>Comprobando tu invitación...</h1>
          <p>Estamos buscando el servidor al que pertenece esta invitación.</p>
        </div>
      )}

      {!isLoading && previewError && (
        <div className={`invite-state-card ${previewError.kind}`} role="alert">
          <div className="invite-state-icon" aria-hidden="true">
            {previewError.kind === 'invalid' ? '×' : '!'}
          </div>
          <p className="section-kicker">
            {previewError.kind === 'invalid' ? 'Invitación no disponible' : 'Problema de conexión'}
          </p>
          <h1>
            {previewError.kind === 'invalid'
              ? 'Esta invitación no se puede usar'
              : 'Invitación no cargada'}
          </h1>
          <p>{previewError.message}</p>
          <div className="invite-actions">
            <Link className="secondary-button" to={HOME_PATH}>
              Volver al inicio
            </Link>
            {previewError.kind === 'generic' && (
              <button
                className="primary-button"
                onClick={() => setReloadKey((key) => key + 1)}
                type="button"
              >
                Inténtalo de nuevo
              </button>
            )}
          </div>
        </div>
      )}

      {!isLoading && preview && (
        <section className="invite-card">
          <p className="section-kicker">Te han invitado a unirte</p>
          <div className="invite-server-icon">
            {preview.serverIconUrl ? (
              <img alt={`Icono del servidor ${preview.serverName}`} src={preview.serverIconUrl} />
            ) : (
              <span aria-hidden="true">{getInitials(preview.serverName)}</span>
            )}
          </div>
          <h1>{preview.serverName}</h1>
          <p className="invite-description">
            Únete a este servidor para ver sus canales y conectar con su comunidad.
          </p>

          {joinError && (
            <div className={`invite-join-error ${joinError.kind}`} role="alert">
              <strong>
                {joinError.kind === 'banned'
                  ? BANNED_FROM_SERVER_TITLE
                  : joinError.kind === 'invalid'
                    ? 'Invitación no disponible'
                    : 'No se pudo unir al servidor'}
              </strong>
              <span>{joinError.message}</span>
            </div>
          )}

          <div className="invite-actions">
            <Link className="secondary-button" to={HOME_PATH}>
              Ahora no
            </Link>
            <button
              className="primary-button"
              disabled={isJoining}
              onClick={async () => {
                if (!code) return;
                setJoinError(null);
                setIsJoining(true);

                try {
                  const result = await invitesApi.join(code);
                  await reloadServers();
                  navigate(`/servers/${result.serverId}`, { replace: true });
                } catch (error) {
                  setJoinError(getInviteError(error));
                  setIsJoining(false);
                }
              }}
              type="button"
            >
              {isJoining ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Uniéndose...
                </>
              ) : (
                'Unirse al servidor'
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
