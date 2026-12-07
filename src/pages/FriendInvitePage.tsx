import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { ApiError, friendErrorMessage, friendInvitesApi, useFriends } from '@discordia/core';
import type { FriendInvitePreview } from '@discordia/core';

import { Avatar } from '../ui/Avatar';

/**
 * /friend-invite/:code: abrir un link de invitación de amistad (US Amigos).
 *
 * Va adentro de ProtectedRoute: sin sesión, el login vuelve acá. Muestra quién
 * invita y, según la relación que ya haya, "Agregar amigo" (acepta el link: quedan
 * amigos al instante) o un aviso ("ya son amigos", "es tu link"). Mismo diseño que
 * InvitePage (invitaciones a servidores).
 */
export function FriendInvitePage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const friends = useFriends();
  const [preview, setPreview] = useState<FriendInvitePreview | null>(null);
  const [loadError, setLoadError] = useState<{ invalid: boolean; message: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setPreview(null);
    setLoadError(null);
    friendInvitesApi
      .preview(code, controller.signal)
      .then(setPreview)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const invalid = error instanceof ApiError && error.status === 404;
        setLoadError({
          invalid,
          message: friendErrorMessage(error, 'No se pudo cargar la invitación. Probá de nuevo.'),
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [code, reloadKey]);

  const accept = async () => {
    setAccepting(true);
    setAcceptError(null);
    try {
      await friendInvitesApi.accept(code);
      // El socket también avisa (friend.request.accepted), pero no hace falta esperarlo.
      friends.reload();
      navigate('/friends', { replace: true });
    } catch (error) {
      setAcceptError(friendErrorMessage(error, 'No se pudo aceptar la invitación.'));
      setAccepting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="invite-view">
        <div className="invite-state-card" role="status">
          <span className="spinner invite-spinner" aria-hidden="true" />
          <h1>Comprobando tu invitación...</h1>
        </div>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div className="invite-view">
        <div
          className={`invite-state-card ${loadError?.invalid ? 'invalid' : 'generic'}`}
          role="alert"
        >
          <div className="invite-state-icon" aria-hidden="true">
            {loadError?.invalid ? '×' : '!'}
          </div>
          <h1>
            {loadError?.invalid ? 'Esta invitación no se puede usar' : 'Invitación no cargada'}
          </h1>
          <p>{loadError?.message}</p>
          <div className="invite-actions">
            <Link className="secondary-button" to="/friends">
              Ir a Amigos
            </Link>
            {!loadError?.invalid && (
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
      </div>
    );
  }

  const { inviter, status } = preview;
  const note =
    status === 'self'
      ? 'Este es tu propio link. Compartilo para que te agreguen.'
      : status === 'friends'
        ? `Ya sos amigo de ${inviter.name}.`
        : null;

  return (
    <div className="invite-view">
      <section className="invite-card">
        <p className="section-kicker">Invitación de amistad</p>
        <div className="flex justify-center">
          <Avatar id={inviter.id} name={inviter.name} size="lg" src={inviter.avatar_url} />
        </div>
        <h1>{inviter.name}</h1>
        <p className="invite-description">
          {note ?? `${inviter.name} te invitó a ser su amigo en Discordia.`}
        </p>

        {acceptError && (
          <div className="invite-join-error generic" role="alert">
            <strong>No se pudo agregar</strong>
            <span>{acceptError}</span>
          </div>
        )}

        <div className="invite-actions">
          <Link className="secondary-button" to="/friends">
            {note ? 'Ir a Amigos' : 'Ahora no'}
          </Link>
          {!note && (
            <button
              className="primary-button"
              disabled={accepting}
              onClick={() => void accept()}
              type="button"
            >
              {accepting ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Agregando...
                </>
              ) : (
                'Agregar amigo'
              )}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
