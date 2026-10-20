import { useEffect, useRef, useState } from 'react';
import type { ServerSummary } from '@discordia/core';

import { getUserErrorMessage } from '@discordia/core';

interface DeleteServerModalProps {
  server: ServerSummary;
  onClose: () => void;
  onDelete: (confirmationName: string) => Promise<void>;
  onDeleted: () => void;
}

export function DeleteServerModal({
  server,
  onClose,
  onDelete,
  onDeleted,
}: DeleteServerModalProps) {
  const [confirmationName, setConfirmationName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);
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
      ref={dialogRef}
      className="modal"
      aria-labelledby="delete-server-title"
      aria-describedby="delete-server-description"
      aria-busy={isDeleting}
      onCancel={(event) => {
        event.preventDefault();
        if (!deletingRef.current) onClose();
      }}
    >
      <h2 id="delete-server-title">Eliminar servidor</h2>
      <p id="delete-server-description">
        ¿Eliminar <strong>{server.name}</strong> y sus canales de forma permanente? Esta acción no
        se puede deshacer.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (deletingRef.current || confirmationName !== server.name) return;
          deletingRef.current = true;
          setIsDeleting(true);
          setError(null);
          try {
            await onDelete(confirmationName);
            onDeleted();
          } catch (caughtError) {
            setError(
              getUserErrorMessage(caughtError, 'No se pudo eliminar el servidor.'),
            );
          } finally {
            deletingRef.current = false;
            setIsDeleting(false);
          }
        }}
      >
        <label htmlFor="delete-server-confirmation">Escribe el nombre exacto del servidor para confirmar</label>
        <input
          id="delete-server-confirmation"
          autoComplete="off"
          spellCheck={false}
          required
          value={confirmationName}
          disabled={isDeleting}
          onChange={(event) => setConfirmationName(event.target.value)}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={isDeleting}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            className="danger-button"
            type="submit"
            disabled={isDeleting || confirmationName !== server.name}
          >
            {isDeleting ? 'Eliminando...' : 'Eliminar servidor de forma permanente'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
