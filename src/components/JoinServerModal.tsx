import { useCallback, useEffect, useRef, useState } from 'react';
import { useLightDismiss } from '../hooks/useLightDismiss';

interface JoinServerModalProps {
  onClose: () => void;
  onContinue: (code: string) => void;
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

export function JoinServerModal({ onClose, onContinue }: JoinServerModalProps) {
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestClose = useCallback(() => {
    if (!invite.trim() || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
      onClose();
  }, [invite, onClose]);
  const lightDismiss = useLightDismiss<HTMLDivElement>(requestClose);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [requestClose]);

  return (
    <div className="modal-backdrop" {...lightDismiss}>
      <section
        aria-labelledby="join-server-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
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
      </section>
    </div>
  );
}
