import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, getUserErrorMessage, serversApi, useUserProfiles } from '@discordia/core';
import type { ServerBan, ServerSummary } from '@discordia/core';

interface BansModalProps {
  server: ServerSummary;
  onClose: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium' });

function mergeBans(current: ServerBan[], incoming: ServerBan[]): ServerBan[] {
  const ids = new Set(current.map((ban) => ban.id));
  return [...current, ...incoming.filter((ban) => !ids.has(ban.id))];
}

export function BansModal({ server, onClose }: BansModalProps) {
  const [bans, setBans] = useState<ServerBan[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ServerBan | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const revokingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const profiles = useUserProfiles(bans.flatMap((ban) => [ban.userId, ban.bannedBy]));
  const displayName = (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8);

  const loadBans = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const page = await serversApi.listBans(server.id, undefined, signal);
        if (signal?.aborted) return;
        setBans(page.data);
        setNextCursor(page.nextCursor);
      } catch (loadError) {
        if (signal?.aborted) return;
        setError(getUserErrorMessage(loadError, 'No se pudieron cargar los baneos.'));
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [server.id],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const controller = new AbortController();
    dialog?.showModal();
    void loadBans(controller.signal);
    return () => {
      controller.abort();
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [loadBans]);

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await serversApi.listBans(server.id, nextCursor);
      setBans((current) => mergeBans(current, page.data));
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      setError(getUserErrorMessage(loadError, 'No se pudieron cargar más baneos.'));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const revoke = async () => {
    if (!confirmation || revokingRef.current) return;
    revokingRef.current = true;
    setIsRevoking(true);
    setActionError(null);

    const ban = confirmation;
    const removeFromList = () =>
      setBans((current) => current.filter((currentBan) => currentBan.id !== ban.id));
    try {
      await serversApi.revokeBan(server.id, ban.userId);
      removeFromList();
      setConfirmation(null);
      setNotice(
        `Se revocó el baneo de ${displayName(ban.userId)}. Puede volver a unirse con una invitación válida.`,
      );
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.status === 404) {
        // Otro moderador ya lo revocó: la lista estaba desactualizada.
        removeFromList();
        setConfirmation(null);
        setNotice(`${displayName(ban.userId)} ya no estaba baneado.`);
      } else if (caughtError instanceof ApiError && caughtError.status === 403) {
        setActionError('No tenés permiso para revocar baneos en este servidor.');
      } else {
        setActionError(getUserErrorMessage(caughtError, 'No se pudo revocar el baneo.'));
      }
    } finally {
      revokingRef.current = false;
      setIsRevoking(false);
    }
  };

  return (
    <dialog
      aria-busy={isLoading || isRevoking}
      aria-labelledby="server-bans-title"
      className="modal ownership-transfers-modal server-bans-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!revokingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      {confirmation ? (
        <>
          <h2 id="server-bans-title">Revocar baneo</h2>
          <p>
            <strong>{displayName(confirmation.userId)}</strong> podrá volver a unirse a{' '}
            <strong>{server.name}</strong> con una invitación válida. No se lo agregará
            automáticamente.
          </p>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isRevoking}
              onClick={() => {
                setConfirmation(null);
                setActionError(null);
              }}
              type="button"
            >
              Volver
            </button>
            <button
              className="danger-button"
              disabled={isRevoking}
              onClick={() => void revoke()}
              type="button"
            >
              {isRevoking ? 'Revocando...' : 'Revocar baneo'}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="server-bans-title">Baneos de {server.name}</h2>
          <p>Los usuarios baneados no pueden volver a unirse con ninguna invitación.</p>

          {notice && (
            <p className="server-bans-notice" role="status">
              {notice}
            </p>
          )}

          {isLoading && (
            <div className="transfer-list-state" role="status">
              <span aria-hidden="true" className="spinner" />
              Cargando baneos...
            </div>
          )}

          {!isLoading && error && bans.length === 0 && (
            <div className="transfer-list-error" role="alert">
              <span>{error}</span>
              <button onClick={() => void loadBans()} type="button">
                Reintentar
              </button>
            </div>
          )}

          {!isLoading && !error && bans.length === 0 && (
            <p className="transfer-list-empty">No hay usuarios baneados.</p>
          )}

          {!isLoading && bans.length > 0 && (
            <ul className="ownership-transfer-list">
              {bans.map((ban) => (
                <li key={ban.id}>
                  <div className="ownership-transfer-heading">
                    <strong title={ban.userId}>{displayName(ban.userId)}</strong>
                    <span>{dateFormatter.format(new Date(ban.createdAt))}</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Baneado por</dt>
                      <dd title={ban.bannedBy}>{displayName(ban.bannedBy)}</dd>
                    </div>
                    <div>
                      <dt>Motivo</dt>
                      <dd>{ban.reason ?? 'Sin motivo'}</dd>
                    </div>
                  </dl>
                  <div className="ownership-transfer-actions">
                    <button
                      aria-label={`Revocar baneo de ${displayName(ban.userId)}`}
                      className="danger-button"
                      onClick={() => {
                        setNotice(null);
                        setConfirmation(ban);
                      }}
                      type="button"
                    >
                      Revocar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {error && bans.length > 0 && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {nextCursor && !isLoading && (
            <button
              className="members-load-more"
              disabled={isLoadingMore}
              onClick={() => void loadMore()}
              type="button"
            >
              {isLoadingMore ? 'Cargando...' : 'Cargar más'}
            </button>
          )}

          <div className="modal-actions">
            <button className="secondary-button" onClick={onClose} type="button">
              Cerrar
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
