import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import type { CreatedInvite } from '../types/invite';

interface CreateInviteModalProps {
  serverName: string;
  onClose: () => void;
  onCreate: () => Promise<CreatedInvite>;
}

type CopyState = 'idle' | 'copied' | 'error';

export function CreateInviteModal({ serverName, onClose, onCreate }: CreateInviteModalProps) {
  const [invite, setInvite] = useState<CreatedInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const invitePath = invite ? `/invite/${encodeURIComponent(invite.code)}` : '';
  const inviteUrl = invitePath ? `${window.location.origin}${invitePath}` : '';

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isLoading, onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !isLoading) onClose();
      }}
    >
      <section
        aria-labelledby="create-invite-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-icon invite-modal-icon" aria-hidden="true">
          ✦
        </div>
        <h2 id="create-invite-title">Invite People</h2>

        {invite ? (
          <>
            <p>
              Your invite for <strong>{serverName}</strong> is ready to share.
            </p>
            <div className="invite-result">
              <span className="invite-result-label">Invite code</span>
              <code>{invite.code}</code>
              <span className="invite-result-label">Invite URL</span>
              <div className="invite-link-row">
                <input aria-label="Invite URL" readOnly value={inviteUrl} />
                <button
                  className="primary-button copy-invite-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(inviteUrl);
                      setCopyState('copied');
                    } catch {
                      setCopyState('error');
                    }
                  }}
                  type="button"
                >
                  {copyState === 'copied' ? 'Copied!' : 'Copy'}
                </button>
              </div>
              {copyState === 'error' && (
                <p className="form-error" role="alert">
                  Could not access the clipboard. Select and copy the URL manually.
                </p>
              )}
            </div>
            <div className="modal-actions invite-result-actions">
              <Link className="secondary-button" onClick={onClose} to={invitePath}>
                Preview invite
              </Link>
              <button className="primary-button" onClick={onClose} type="button">
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Create a reusable invite for <strong>{serverName}</strong>. It will use the server’s
              default expiration and usage settings.
            </p>
            {error && (
              <p className="form-error invite-create-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="secondary-button"
                disabled={isLoading}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="primary-button"
                disabled={isLoading}
                onClick={async () => {
                  setError(null);
                  setIsLoading(true);

                  try {
                    setInvite(await onCreate());
                  } catch (caughtError) {
                    setError(
                      caughtError instanceof Error
                        ? caughtError.message
                        : 'Something went wrong while creating the invite.',
                    );
                  } finally {
                    setIsLoading(false);
                  }
                }}
                type="button"
              >
                {isLoading ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> Generating...
                  </>
                ) : (
                  'Generate invite'
                )}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
