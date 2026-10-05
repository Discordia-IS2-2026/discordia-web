import { useEffect, useRef, useState } from 'react';

import { ApiError, getUserErrorMessage, useUserProfiles } from '@discordia/core';
import type { ServerBan, ServerMember, ServerSummary } from '@discordia/core';

export const BAN_REASON_MAX_LENGTH = 512;

interface BanMemberModalProps {
  server: ServerSummary;
  member: ServerMember;
  onClose: () => void;
  onBan: (reason?: string) => Promise<ServerBan>;
  onBanned: (ban: ServerBan) => void;
}

function getBanErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return 'No podés banearte a vos mismo.';
      case 403:
        return 'No tenés permiso para banear miembros de este servidor.';
      case 404:
        return 'El servidor ya no existe.';
      case 409:
        return 'No se puede banear al owner del servidor.';
    }
  }

  return getUserErrorMessage(error, 'No se pudo banear al miembro. Intentá de nuevo.');
}

export function BanMemberModal({ server, member, onClose, onBan, onBanned }: BanMemberModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBanning, setIsBanning] = useState(false);
  const memberProfile = useUserProfiles([member.userId])[member.userId];
  const banningRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const memberName = memberProfile?.name ?? member.userId.slice(0, 8);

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
      aria-busy={isBanning}
      aria-describedby="ban-member-description"
      aria-labelledby="ban-member-title"
      className="modal ban-member-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!banningRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="ban-member-title">Banear miembro</h2>
      <p id="ban-member-description">
        <strong>{memberName}</strong> perderá el acceso a <strong>{server.name}</strong> y no podrá
        volver a unirse con ninguna invitación mientras el baneo esté activo.
      </p>

      <div className="transfer-recipient-summary">
        <span aria-hidden="true" className="member-avatar">
          {memberProfile ? memberProfile.name.slice(0, 1).toUpperCase() : '◉'}
        </span>
        <div>
          <span>Miembro</span>
          {memberProfile && <strong>{memberProfile.name}</strong>}
          <code>{member.userId}</code>
        </div>
      </div>

      <label htmlFor="ban-member-reason">Motivo (opcional)</label>
      <textarea
        aria-describedby="ban-member-reason-hint"
        disabled={isBanning}
        id="ban-member-reason"
        maxLength={BAN_REASON_MAX_LENGTH}
        onChange={(event) => setReason(event.target.value)}
        rows={3}
        value={reason}
      />
      <p className="field-help" id="ban-member-reason-hint">
        {reason.length}/{BAN_REASON_MAX_LENGTH}
      </p>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="modal-actions">
        <button className="secondary-button" disabled={isBanning} onClick={onClose} type="button">
          Cancelar
        </button>
        <button
          className="danger-button"
          disabled={isBanning}
          onClick={async () => {
            if (banningRef.current) return;
            banningRef.current = true;
            setIsBanning(true);
            setError(null);
            try {
              const trimmedReason = reason.trim();
              onBanned(await onBan(trimmedReason === '' ? undefined : trimmedReason));
            } catch (caughtError) {
              setError(getBanErrorMessage(caughtError));
            } finally {
              banningRef.current = false;
              setIsBanning(false);
            }
          }}
          type="button"
        >
          {isBanning ? 'Baneando...' : 'Banear'}
        </button>
      </div>
    </dialog>
  );
}
