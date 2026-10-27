import { useEffect, useRef } from 'react';

import {
  formatCustomStatus,
  useCommonServers,
  usePublicProfile,
  useUserPresence,
} from '@discordia/core';
import type { UserPresenceStatus } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';

const PRESENCE_LABEL: Record<UserPresenceStatus, string> = {
  online: 'En línea',
  idle: 'Ausente',
  dnd: 'No molestar',
  offline: 'Desconectado',
};

interface PublicProfileModalProps {
  userId: string;
  onClose: () => void;
  /** Abre la conversación directa con este usuario; no carga mensajes en el perfil. */
  onSendDirectMessage?: (userId: string) => void;
}

/**
 * Perfil publico de otro usuario (CA1): nombre, foto, descripcion, estado de
 * actividad y servidores en comun. No muestra email ni datos de mensajeria
 * (CA2). Si la cuenta no esta disponible, muestra el estado 404 (CA3).
 */
export function PublicProfileModal({
  userId,
  onClose,
  onSendDirectMessage,
}: PublicProfileModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef(document.activeElement);
  const lightDismiss = useLightDismiss<HTMLDialogElement>(onClose);
  const { profile, isLoading, notFound, error, reload } = usePublicProfile(userId);
  const {
    servers,
    isLoading: areServersLoading,
    error: serversError,
    reload: reloadServers,
  } = useCommonServers(userId, Boolean(profile));
  const { presence } = useUserPresence([userId]);
  const status = presence[userId] ?? 'offline';

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = previousFocusRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      {...lightDismiss}
      aria-label={profile ? `Perfil de ${profile.name}` : 'Perfil público'}
      className="modal public-profile-modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <button
        aria-label="Cerrar perfil"
        autoFocus
        className="public-profile-close"
        onClick={onClose}
        type="button"
      >
        ×
      </button>

      {isLoading && (
        <div className="public-profile-state" role="status">
          <span aria-hidden="true" className="spinner" />
          Cargando perfil...
        </div>
      )}

      {!isLoading && notFound && (
        <div className="public-profile-state" role="alert">
          <strong>Perfil no disponible</strong>
          <span>Este perfil no está disponible.</span>
          <span>La cuenta puede haber sido suspendida o eliminada.</span>
        </div>
      )}

      {!isLoading && error && (
        <div className="public-profile-state" role="alert">
          <strong>Perfil no disponible</strong>
          <span>{error}</span>
          <button onClick={reload} type="button">
            Reintentar
          </button>
        </div>
      )}

      {!isLoading && profile && (
        <>
          <header className="public-profile-header">
            <span aria-hidden="true" className="public-profile-avatar">
              {profile.avatar_url ? (
                <img alt="" src={profile.avatar_url} />
              ) : (
                profile.name.slice(0, 1).toUpperCase()
              )}
            </span>
            <div className="public-profile-identity">
              <h2>{profile.name}</h2>
              {formatCustomStatus(profile) ? (
                <p className="public-profile-custom-status">
                  {formatCustomStatus(profile)}
                </p>
              ) : null}
              <p className="public-profile-status">
                <span aria-hidden="true" className="presence-dot" data-status={status} />
                {PRESENCE_LABEL[status]}
              </p>
            </div>
          </header>

          {onSendDirectMessage && (
            <div className="public-profile-actions">
              <button
                className="public-profile-message"
                onClick={() => onSendDirectMessage(userId)}
                type="button"
              >
                Mandar MD
              </button>
            </div>
          )}

          <section className="public-profile-section">
            <h3>Descripción</h3>
            <p className="public-profile-bio">
              {profile.bio?.trim() ? profile.bio : 'Sin descripción.'}
            </p>
          </section>

          <section className="public-profile-section">
            <h3>Servidores en común</h3>
            {areServersLoading && (
              <p className="public-profile-state" role="status">
                Cargando servidores...
              </p>
            )}
            {!areServersLoading && serversError && (
              <p className="public-profile-state" role="alert">
                {serversError}{' '}
                <button onClick={reloadServers} type="button">
                  Reintentar
                </button>
              </p>
            )}
            {!areServersLoading && !serversError && servers.length === 0 && (
              <p className="public-profile-state">No tienen servidores en común.</p>
            )}
            {servers.length > 0 && (
              <ul className="common-servers-list">
                {servers.map((server) => (
                  <li className="common-server" key={server.id}>
                    <span aria-hidden="true" className="common-server-icon">
                      {server.iconUrl ? (
                        <img alt="" src={server.iconUrl} />
                      ) : (
                        server.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span className="common-server-name">{server.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </dialog>
  );
}
