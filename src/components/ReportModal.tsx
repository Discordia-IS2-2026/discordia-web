import { useEffect, useRef, useState } from 'react';

import {
  getReportErrorMessage,
  REPORT_REASON_MAX_LENGTH,
  serversApi,
  useUserProfiles,
} from '@discordia/core';
import type { CreateReportInput } from '@discordia/core';

export type ReportTarget =
  | { targetType: 'MESSAGE'; messageId: string; authorId: string; content: string }
  | { targetType: 'USER'; userId: string };

interface ReportModalProps {
  serverId: string;
  serverName: string;
  target: ReportTarget;
  onClose: () => void;
}

const toInput = (target: ReportTarget, reason: string): CreateReportInput =>
  target.targetType === 'MESSAGE'
    ? { targetType: 'MESSAGE', messageId: target.messageId, reason }
    : { targetType: 'USER', userId: target.userId, reason };

/** Reportar un mensaje o un miembro a los moderadores del servidor. */
export function ReportModal({ serverId, serverName, target, onClose }: ReportModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const sendingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isMessage = target.targetType === 'MESSAGE';
  const targetUserId = target.targetType === 'MESSAGE' ? target.authorId : target.userId;
  const targetProfile = useUserProfiles([targetUserId])[targetUserId];
  const targetName = targetProfile?.name ?? targetUserId.slice(0, 8);
  const trimmedReason = reason.trim();

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const send = async () => {
    if (sendingRef.current || trimmedReason === '') return;
    sendingRef.current = true;
    setIsSending(true);
    setError(null);
    try {
      await serversApi.createReport(serverId, toInput(target, trimmedReason));
      setIsSent(true);
    } catch (caughtError) {
      setError(getReportErrorMessage(caughtError, target.targetType));
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  return (
    <dialog
      aria-busy={isSending}
      aria-labelledby="report-title"
      className="modal report-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!sendingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="report-title">{isMessage ? 'Reportar mensaje' : 'Reportar miembro'}</h2>

      {isSent ? (
        <>
          <p role="status">
            Enviamos tu reporte a los moderadores de <strong>{serverName}</strong>. Lo van a revisar
            lo antes posible.
          </p>
          <div className="modal-actions">
            <button className="primary-button" onClick={onClose} type="button">
              Cerrar
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Los moderadores de <strong>{serverName}</strong> van a ver tu reporte.{' '}
            {isMessage ? 'Se guarda una copia del mensaje tal como está ahora.' : ''}
          </p>

          {target.targetType === 'MESSAGE' ? (
            <blockquote className="report-target">
              <strong>{targetName}</strong>
              <span>{target.content}</span>
            </blockquote>
          ) : (
            <p className="report-target">
              <strong>{targetName}</strong>
            </p>
          )}

          <label htmlFor="report-reason">Motivo</label>
          <textarea
            aria-describedby="report-reason-hint"
            disabled={isSending}
            id="report-reason"
            maxLength={REPORT_REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Cuéntales qué pasó"
            required
            rows={4}
            value={reason}
          />
          <p className="field-help" id="report-reason-hint">
            {reason.length}/{REPORT_REASON_MAX_LENGTH}
          </p>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isSending}
              onClick={onClose}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="danger-button"
              disabled={isSending || trimmedReason === ''}
              onClick={() => void send()}
              type="button"
            >
              {isSending ? 'Enviando...' : 'Enviar reporte'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
