import { useCallback, useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import type { Server } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';

interface CreateServerModalProps {
  onClose: () => void;
  onCreate: (name: string) => Promise<Server>;
  onCreated: (server: Server) => void;
}

export function CreateServerModal({ onClose, onCreate, onCreated }: CreateServerModalProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestClose = useCallback(() => {
    if (
      !isLoading &&
      (!name.trim() || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
    )
      onClose();
  }, [isLoading, name, onClose]);
  const lightDismiss = useLightDismiss<HTMLDivElement>(requestClose);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        requestClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isLoading, requestClose]);

  return (
    <div className="modal-backdrop" {...lightDismiss}>
      <section
        aria-labelledby="create-server-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-icon" aria-hidden="true">
          +
        </div>
        <h2 id="create-server-title">Crear servidor</h2>
        <p>Dale un nombre a tu nueva comunidad. Siempre puedes cambiarlo después.</p>

        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const trimmedName = name.trim();

            if (!trimmedName) {
              setError('Escribe un nombre para tu servidor.');
              return;
            }

            setError(null);
            setIsLoading(true);

            try {
              const server = await onCreate(trimmedName);
              onCreated(server);
            } catch (caughtError) {
              setError(getUserErrorMessage(caughtError, 'Ocurrió un error al crear el servidor.'));
              setIsLoading(false);
            }
          }}
        >
          <label htmlFor="server-name">Nombre del servidor</label>
          <input
            autoComplete="off"
            disabled={isLoading}
            id="server-name"
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            placeholder="Mi servidor increíble"
            ref={inputRef}
            value={name}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="secondary-button"
              disabled={isLoading}
              onClick={requestClose}
              type="button"
            >
              Cancelar
            </button>
            <button className="primary-button" disabled={isLoading || !name.trim()} type="submit">
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Creando...
                </>
              ) : (
                'Crear'
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
