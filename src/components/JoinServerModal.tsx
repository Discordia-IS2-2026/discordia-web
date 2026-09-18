import { useEffect, useRef, useState } from 'react';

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

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        aria-labelledby="join-server-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-icon join-modal-icon" aria-hidden="true">
          ↗
        </div>
        <h2 id="join-server-title">Join a Server</h2>
        <p>Enter an invite code or paste an invite link to preview the server.</p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const code = extractInviteCode(invite);

            if (!code) {
              setError('Enter a valid Discordia invite code or URL.');
              return;
            }

            onContinue(code);
          }}
        >
          <label htmlFor="invite-code">Invite code or URL</label>
          <input
            aria-invalid={error ? true : undefined}
            autoCapitalize="none"
            autoComplete="off"
            id="invite-code"
            onChange={(event) => {
              setInvite(event.target.value);
              setError(null);
            }}
            placeholder="Invite code or https://.../invite/code"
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
            <button className="secondary-button" onClick={onClose} type="button">
              Cancel
            </button>
            <button className="primary-button" disabled={!invite.trim()} type="submit">
              Preview invite
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
