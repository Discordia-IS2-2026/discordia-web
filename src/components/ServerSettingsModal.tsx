import { useEffect, useRef } from 'react';

import type { ServerSummary } from '@discordia/core';

interface ServerSettingsModalProps {
  server: ServerSummary;
  isOwner: boolean;
  onClose: () => void;
  onDelete?: () => void;
  onLeave?: () => void;
  onOpenBans?: () => void;
  onOpenOwnershipTransfers: () => void;
}

export function ServerSettingsModal({
  server,
  isOwner,
  onClose,
  onDelete,
  onLeave,
  onOpenBans,
  onOpenOwnershipTransfers,
}: ServerSettingsModalProps) {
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
      className="modal server-settings-modal"
      aria-labelledby="server-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="server-settings-title">Server settings</h2>
      <p>{server.name}</p>
      <section className="ownership-settings-zone" aria-labelledby="ownership-settings-title">
        <h3 id="ownership-settings-title">Transferencias de propiedad</h3>
        <p>Revisá las solicitudes pendientes enviadas o recibidas para este servidor.</p>
        <button className="secondary-button" onClick={onOpenOwnershipTransfers} type="button">
          Ver transferencias pendientes
        </button>
      </section>
      {isOwner && onOpenBans && (
        <section className="ownership-settings-zone" aria-labelledby="server-bans-settings-title">
          <h3 id="server-bans-settings-title">Baneos</h3>
          <p>Revisá quiénes están baneados de este servidor y revocá baneos.</p>
          <button className="secondary-button" onClick={onOpenBans} type="button">
            Ver baneados
          </button>
        </section>
      )}
      {isOwner ? (
        <section className="channel-danger-zone" aria-labelledby="server-deletion-title">
          <h3 id="server-deletion-title">Delete server</h3>
          <p>Permanently delete this server and its channels. This action cannot be undone.</p>
          <button className="danger-button" onClick={onDelete} type="button">
            Delete server
          </button>
        </section>
      ) : (
        <section className="leave-server-zone" aria-labelledby="leave-server-section-title">
          <h3 id="leave-server-section-title">Abandonar servidor</h3>
          <p>
            Dejarás de tener acceso a sus canales, pero el servidor seguirá disponible para sus
            miembros.
          </p>
          <button className="leave-server-button" onClick={onLeave} type="button">
            Abandonar servidor
          </button>
        </section>
      )}
      <div className="modal-actions">
        <button autoFocus className="secondary-button" onClick={onClose} type="button">
          Close
        </button>
      </div>
    </dialog>
  );
}
