import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { getUserErrorMessage } from '@discordia/core';

import type { CreatedInvite } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';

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
  const lightDismiss = useLightDismiss<HTMLDivElement>(() => {
    if (!isLoading) onClose();
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isLoading, onClose]);

  return (
    <div className="modal-backdrop" {...lightDismiss}>
      <section
        aria-labelledby="create-invite-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-icon invite-modal-icon" aria-hidden="true">
          ✦
        </div>
        <h2 id="create-invite-title">Invitar a personas</h2>

        {invite ? (
          <>
            <p>
              Tu invitación para <strong>{serverName}</strong> está lista para compartir.
            </p>
            <div className="invite-result">
              <span className="invite-result-label">Código de invitación</span>
              <code>{invite.code}</code>
              <span className="invite-result-label">URL de invitación</span>
              <div className="invite-link-row">
                <input aria-label="URL de invitación" readOnly value={inviteUrl} />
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
                  {copyState === 'copied' ? '¡Copiado!' : 'Copiar'}
                </button>
              </div>
              {copyState === 'error' && (
                <p className="form-error" role="alert">
                  No se pudo acceder al portapapeles. Selecciona y copia la URL manualmente.
                </p>
              )}
            </div>
            <div className="modal-actions invite-result-actions">
              <Link className="secondary-button" onClick={onClose} to={invitePath}>
                Vista previa de la invitación
              </Link>
              <button className="primary-button" onClick={onClose} type="button">
                Listo
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Crea una invitación reutilizable para <strong>{serverName}</strong>. Usará los ajustes
              de expiración y uso predeterminados del servidor.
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
                Cancelar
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
                      getUserErrorMessage(caughtError, 'Ocurrió un error al crear la invitación.'),
                    );
                  } finally {
                    setIsLoading(false);
                  }
                }}
                type="button"
              >
                {isLoading ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> Generando...
                  </>
                ) : (
                  'Generar invitación'
                )}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
