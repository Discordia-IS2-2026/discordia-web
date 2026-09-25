import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import type { LeaveServerResponse, ServerSummary } from '../types/server';

interface LeaveServerModalProps {
  server: ServerSummary;
  onClose: () => void;
  onLeave: () => Promise<LeaveServerResponse>;
  onLeft: () => void;
}

export function LeaveServerModal({ server, onClose, onLeave, onLeft }: LeaveServerModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const leavingRef = useRef(false);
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
      aria-busy={isLeaving}
      aria-describedby="leave-server-description"
      aria-labelledby="leave-server-title"
      className="modal leave-server-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!leavingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="leave-server-title">Abandonar servidor</h2>
      <p id="leave-server-description">
        ¿Querés abandonar <strong>{server.name}</strong>? Dejarás de tener acceso a sus canales. El
        servidor y el contenido de los demás miembros no se eliminarán.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button className="secondary-button" disabled={isLeaving} onClick={onClose} type="button">
          Cancelar
        </button>
        <button
          className="leave-server-button"
          disabled={isLeaving}
          onClick={async () => {
            if (leavingRef.current) return;
            leavingRef.current = true;
            setIsLeaving(true);
            setError(null);
            try {
              await onLeave();
              onLeft();
            } catch (caughtError) {
              setError(
                caughtError instanceof ApiError && caughtError.status === 409
                  ? 'El owner debe transferir la propiedad o eliminar el servidor antes de abandonarlo.'
                  : getUserErrorMessage(caughtError, 'No se pudo abandonar el servidor.'),
              );
            } finally {
              leavingRef.current = false;
              setIsLeaving(false);
            }
          }}
          type="button"
        >
          {isLeaving ? 'Abandonando...' : 'Abandonar servidor'}
        </button>
      </div>
    </dialog>
  );
}
