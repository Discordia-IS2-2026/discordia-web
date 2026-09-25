import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import { useUserProfiles } from '../hooks/useUserProfiles';
import type { OwnershipTransfer } from '../types/ownershipTransfer';
import type { ServerMember, ServerSummary } from '../types/server';

interface RequestOwnershipTransferModalProps {
  server: ServerSummary;
  recipient: ServerMember;
  onClose: () => void;
  onRequest: () => Promise<OwnershipTransfer>;
  onRequested: (transfer: OwnershipTransfer) => void;
  onRefreshMembers: () => void;
}

export function RequestOwnershipTransferModal({
  server,
  recipient,
  onClose,
  onRequest,
  onRequested,
  onRefreshMembers,
}: RequestOwnershipTransferModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConflict, setIsConflict] = useState(false);
  const recipientProfile = useUserProfiles([recipient.userId])[recipient.userId];
  const submittingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      aria-busy={isSubmitting}
      aria-describedby="request-transfer-description"
      aria-labelledby="request-transfer-title"
      className="modal ownership-transfer-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!submittingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="request-transfer-title">Transferir propiedad</h2>
      <p id="request-transfer-description">
        La propiedad de <strong>{server.name}</strong> no cambiará todavía. El destinatario deberá
        aceptar la solicitud antes de convertirse en owner.
      </p>

      <div className="transfer-recipient-summary">
        <span aria-hidden="true" className="member-avatar">
          {recipientProfile ? recipientProfile.name.slice(0, 1).toUpperCase() : '◉'}
        </span>
        <div>
          <span>Destinatario</span>
          {recipientProfile && <strong>{recipientProfile.name}</strong>}
          <code>{recipient.userId}</code>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="modal-actions">
        <button
          className="secondary-button"
          disabled={isSubmitting}
          onClick={onClose}
          type="button"
        >
          Cancelar
        </button>
        <button
          className="primary-button"
          disabled={isSubmitting}
          onClick={async () => {
            if (submittingRef.current) return;
            submittingRef.current = true;
            setIsSubmitting(true);
            setError(null);
            setIsConflict(false);
            try {
              onRequested(await onRequest());
            } catch (caughtError) {
              const conflict = caughtError instanceof ApiError && caughtError.status === 409;
              setIsConflict(conflict);
              setError(
                conflict
                  ? caughtError.message
                  : getUserErrorMessage(
                      caughtError,
                      'No se pudo solicitar la transferencia de propiedad.',
                    ),
              );
            } finally {
              submittingRef.current = false;
              setIsSubmitting(false);
            }
          }}
          type="button"
        >
          {isSubmitting ? 'Solicitando...' : 'Solicitar transferencia'}
        </button>
      </div>
      {isConflict && (
        <button className="refresh-members-button" onClick={onRefreshMembers} type="button">
          Actualizar miembros
        </button>
      )}
    </dialog>
  );
}
