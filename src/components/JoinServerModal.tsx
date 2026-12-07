import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';

interface JoinServerModalProps {
  onClose: () => void;
  onContinue: (code: string) => void;
  /** Si viene, muestra una flecha "Atrás" que vuelve a las plantillas de "Crear servidor". */
  onBack?: () => void;
}

const INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{32}$/;

function extractInviteCode(value: string): string | null {
  const trimmedValue = value.trim();

  if (INVITE_CODE_PATTERN.test(trimmedValue)) return trimmedValue;

  try {
    const url = new URL(trimmedValue);
    const segments = url.pathname.split('/').filter(Boolean);
    const code = segments.at(-1);
    const inviteSegment = segments.at(-2)?.toLowerCase();

    if (
      code &&
      (inviteSegment === 'invite' || inviteSegment === 'invites') &&
      INVITE_CODE_PATTERN.test(code)
    ) {
      return code;
    }
  } catch {
    return null;
  }

  return null;
}

export function JoinServerModal({ onClose, onContinue, onBack }: JoinServerModalProps) {
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestClose = useCallback(() => {
    if (!invite.trim() || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
      onClose();
  }, [invite, onClose]);

  const requestBack = () => {
    if (!invite.trim() || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
      onBack?.();
  };

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <Modal labelledBy="join-server-title" className="modal" onClose={requestClose}>
      {onBack && (
        <button className="modal-back-button" onClick={requestBack} type="button">
          <Icon name="arrowLeft" size={16} />
          Atrás
        </button>
      )}
      <div className="modal-icon join-modal-icon" aria-hidden="true">
        ↗
      </div>
      <h2 id="join-server-title">Unirse a un servidor</h2>
      <p>Escribe un código de invitación o pega un enlace de invitación para ver el servidor.</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const code = extractInviteCode(invite);

          if (!code) {
            setError('Escribe un código o URL de invitación de Discordia válido.');
            return;
          }

          onContinue(code);
        }}
      >
        <label htmlFor="invite-code">Código o URL de invitación</label>
        <input
          aria-invalid={error ? true : undefined}
          autoCapitalize="none"
          autoComplete="off"
          id="invite-code"
          onChange={(event) => {
            setInvite(event.target.value);
            setError(null);
          }}
          placeholder="Código de invitación o https://.../invite/code"
          ref={inputRef}
          spellCheck={false}
          value={invite}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button className="secondary-button" onClick={requestClose} type="button">
            Cancelar
          </button>
          <button className="primary-button" disabled={!invite.trim()} type="submit">
            Vista previa
          </button>
        </div>
      </form>
    </Modal>
  );
}
