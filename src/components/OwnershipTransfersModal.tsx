import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ApiError,
  getUserErrorMessage,
  ownershipTransfersApi,
  useOwnershipTransfers,
  useUserProfiles,
} from '@discordia/core';
import type { ServerSummary, UserOwnershipTransfer } from '@discordia/core';

import { getOwnershipErrorMessage } from './ownershipErrors';

type TransferAction = 'accept' | 'reject' | 'cancel';

interface OwnershipTransfersModalProps {
  currentUserId: string;
  serverId?: string;
  servers: ServerSummary[];
  onClose: () => void;
  onOwnershipChanged: () => Promise<void> | void;
}

const actionCopy: Record<
  TransferAction,
  { title: string; description: (transfer: UserOwnershipTransfer) => string; button: string }
> = {
  accept: {
    title: 'Aceptar transferencia',
    description: (transfer) =>
      `Pasarás a ser propietario de ${transfer.serverName}. El propietario anterior seguirá siendo miembro.`,
    button: 'Aceptar transferencia',
  },
  reject: {
    title: 'Rechazar transferencia',
    description: (transfer) => `La solicitud para transferirte ${transfer.serverName} se cerrará.`,
    button: 'Rechazar',
  },
  cancel: {
    title: 'Cancelar transferencia',
    description: (transfer) =>
      `La solicitud pendiente de ${transfer.serverName} se cancelará sin cambiar el propietario.`,
    button: 'Cancelar solicitud',
  },
};

export function OwnershipTransfersModal({
  currentUserId,
  serverId,
  servers,
  onClose,
  onOwnershipChanged,
}: OwnershipTransfersModalProps) {
  const [transfers, setTransfers] = useState<UserOwnershipTransfer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    transfer: UserOwnershipTransfer;
    action: TransferAction;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const resolvingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { markRead, onUpdated, reload: reloadPending } = useOwnershipTransfers();

  const loadTransfers = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await ownershipTransfersApi.listMine(signal);
      if (!signal?.aborted) setTransfers(response.data);
    } catch (loadError) {
      if (signal?.aborted) return;
      setError(getUserErrorMessage(loadError, 'No se pudieron cargar las transferencias.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const controller = new AbortController();
    dialog?.showModal();
    void loadTransfers(controller.signal);
    // Abrir las transferencias deja leídos sus avisos (el punto de la campana).
    void markRead();
    return () => {
      controller.abort();
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [loadTransfers, markRead]);

  // Mientras está abierto, cada cambio (del otro usuario o de otra pestaña) lo refresca.
  useEffect(() => onUpdated(() => void loadTransfers()), [onUpdated, loadTransfers]);

  const visibleTransfers = transfers.filter(
    (transfer) => transfer.status === 'PENDING' && (!serverId || transfer.serverId === serverId),
  );
  const profiles = useUserProfiles(
    visibleTransfers.flatMap((transfer) => [transfer.fromOwnerId, transfer.toUserId]),
  );

  const resolveTransfer = async () => {
    if (!confirmation || resolvingRef.current) return;
    resolvingRef.current = true;
    setIsResolving(true);
    setActionError(null);

    const { transfer, action } = confirmation;
    try {
      await ownershipTransfersApi[action](transfer.serverId, transfer.id);
      setConfirmation(null);
      reloadPending();
      await Promise.all([loadTransfers(), onOwnershipChanged()]);
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.status === 409) {
        setConfirmation(null);
        await loadTransfers();
        setError(
          getOwnershipErrorMessage(
            caughtError,
            'La solicitud ya no puede resolverse en su estado actual.',
          ),
        );
      } else {
        setActionError(
          getOwnershipErrorMessage(
            caughtError,
            'No se pudo resolver la transferencia de propiedad.',
          ),
        );
      }
    } finally {
      resolvingRef.current = false;
      setIsResolving(false);
    }
  };

  return (
    <dialog
      aria-busy={isLoading || isResolving}
      aria-labelledby="ownership-transfers-title"
      className="modal ownership-transfers-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!resolvingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      {confirmation ? (
        <>
          <h2 id="ownership-transfers-title">{actionCopy[confirmation.action].title}</h2>
          <p>{actionCopy[confirmation.action].description(confirmation.transfer)}</p>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isResolving}
              onClick={() => {
                setConfirmation(null);
                setActionError(null);
              }}
              type="button"
            >
              Volver
            </button>
            <button
              className={confirmation.action === 'accept' ? 'primary-button' : 'danger-button'}
              disabled={isResolving}
              onClick={() => void resolveTransfer()}
              type="button"
            >
              {isResolving ? 'Procesando...' : actionCopy[confirmation.action].button}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="ownership-transfers-title">
            {serverId ? 'Transferencias del servidor' : 'Transferencias pendientes'}
          </h2>
          <p>
            Revisa las solicitudes que enviaste o recibiste. La propiedad cambia únicamente al
            aceptar una transferencia.
          </p>

          {isLoading && (
            <div className="transfer-list-state" role="status">
              <span aria-hidden="true" className="spinner" />
              Cargando transferencias...
            </div>
          )}

          {!isLoading && error && (
            <div className="transfer-list-error" role="alert">
              <span>{error}</span>
              <button onClick={() => void loadTransfers()} type="button">
                Reintentar
              </button>
            </div>
          )}

          {!isLoading && !error && visibleTransfers.length === 0 && (
            <p className="transfer-list-empty">No hay transferencias pendientes.</p>
          )}

          {!isLoading && visibleTransfers.length > 0 && (
            <ul className="ownership-transfer-list">
              {visibleTransfers.map((transfer) => {
                const isRecipient = transfer.toUserId === currentUserId;
                const canCancel =
                  transfer.fromOwnerId === currentUserId &&
                  servers.some(
                    (server) => server.id === transfer.serverId && server.ownerId === currentUserId,
                  );
                return (
                  <li key={transfer.id}>
                    <div className="ownership-transfer-heading">
                      <strong>{transfer.serverName}</strong>
                      <span>{isRecipient ? 'Recibida' : 'Enviada'}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>De</dt>
                        <dd title={transfer.fromOwnerId}>
                          {profiles[transfer.fromOwnerId]?.name ?? transfer.fromOwnerId.slice(0, 8)}
                        </dd>
                      </div>
                      <div>
                        <dt>Para</dt>
                        <dd title={transfer.toUserId}>
                          {profiles[transfer.toUserId]?.name ?? transfer.toUserId.slice(0, 8)}
                        </dd>
                      </div>
                    </dl>
                    <div className="ownership-transfer-actions">
                      {isRecipient && (
                        <>
                          <button
                            className="secondary-button"
                            onClick={() => setConfirmation({ transfer, action: 'reject' })}
                            type="button"
                          >
                            Rechazar
                          </button>
                          <button
                            className="primary-button"
                            onClick={() => setConfirmation({ transfer, action: 'accept' })}
                            type="button"
                          >
                            Aceptar
                          </button>
                        </>
                      )}
                      {canCancel && (
                        <button
                          className="danger-button"
                          onClick={() => setConfirmation({ transfer, action: 'cancel' })}
                          type="button"
                        >
                          Cancelar solicitud
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isResolving}
              onClick={onClose}
              type="button"
            >
              Cerrar
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
