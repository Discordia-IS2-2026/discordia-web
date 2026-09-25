import { useEffect, useRef } from 'react';

import type { ServerSummary } from '@discordia/core';

interface ServerSettingsModalProps {
  server: ServerSummary;
  onClose: () => void;
  onDelete: () => void;
}

export function ServerSettingsModal({ server, onClose, onDelete }: ServerSettingsModalProps) {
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
      <section className="channel-danger-zone" aria-labelledby="server-deletion-title">
        <h3 id="server-deletion-title">Delete server</h3>
        <p>Permanently delete this server and its channels. This action cannot be undone.</p>
        <button className="danger-button" onClick={onDelete} type="button">
          Delete server
        </button>
      </section>
      <div className="modal-actions">
        <button autoFocus className="secondary-button" onClick={onClose} type="button">
          Close
        </button>
      </div>
    </dialog>
  );
}
