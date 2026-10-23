import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import type { Channel } from '@discordia/core';

interface DeleteChannelModalProps {
  channel: Channel;
  onClose: () => void;
  onDelete: () => Promise<void>;
  onDeleted: () => void;
}

export function DeleteChannelModal({
  channel,
  onClose,
  onDelete,
  onDeleted,
}: DeleteChannelModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deletingRef = useRef(false);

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
      aria-labelledby="delete-channel-title"
      aria-describedby="delete-channel-description"
      aria-busy={isDeleting}
      className="modal delete-channel-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!deletingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="delete-channel-title">Eliminar canal</h2>
      <p id="delete-channel-description">
        ¿Seguro que quieres eliminar <strong>{channel.name}</strong>? Esta acción no se puede
        deshacer.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="secondary-button" disabled={isDeleting} onClick={onClose} type="button">
          Cancelar
        </button>
        <button
          className="danger-button"
          disabled={isDeleting}
          onClick={async () => {
            if (deletingRef.current) return;
            deletingRef.current = true;
            setIsDeleting(true);
            setError(null);
            try {
              await onDelete();
              onDeleted();
            } catch (caughtError) {
              setError(
                getUserErrorMessage(caughtError, 'No se pudo eliminar el canal.'),
              );
            } finally {
              deletingRef.current = false;
              setIsDeleting(false);
            }
          }}
          type="button"
        >
          {isDeleting ? 'Eliminando...' : 'Eliminar canal'}
        </button>
      </div>
    </dialog>
  );
}
