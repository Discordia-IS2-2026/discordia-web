import { useCallback, useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import type { Channel, CreatableChannelType, CreateChannelInput } from '@discordia/core';
import { Modal } from '../ui/Modal';

interface CreateChannelModalProps {
  type: CreatableChannelType;
  categoryId: string | null;
  onClose: () => void;
  onCreate: (input: CreateChannelInput) => Promise<Channel>;
  onCreated: (channel: Channel) => void;
}

export function CreateChannelModal({
  type: initialType,
  categoryId,
  onClose,
  onCreate,
  onCreated,
}: CreateChannelModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<CreatableChannelType>(initialType);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const typeLabel = type === 'TEXT' ? 'Canal de texto' : 'Canal de voz';
  const requestClose = useCallback(() => {
    if (
      !isLoading &&
      (!(name.trim() || type !== initialType) ||
        window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
    )
      onClose();
  }, [isLoading, name, type, initialType, onClose]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <Modal labelledBy="create-channel-title" className="modal" onClose={requestClose}>
      <div className="modal-icon channel-modal-icon" aria-hidden="true">
        {type === 'TEXT' ? '#' : '◖'}
      </div>
      <h2 id="create-channel-title">Crear canal</h2>
      <p>Agrega un nuevo espacio para que tu comunidad se conecte.</p>

      <div className="channel-type-summary">
        <span>{type === 'TEXT' ? '#' : '◖'}</span>
        <div>
          <strong>{typeLabel}</strong>
          <small>
            {type === 'TEXT'
              ? 'Envía mensajes y comparte novedades'
              : 'Habla con los demás por voz'}
          </small>
        </div>
      </div>

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const trimmedName = name.trim();

          if (!trimmedName) {
            setError('Escribe un nombre para el canal.');
            return;
          }

          setError(null);
          setIsLoading(true);

          try {
            const channel = await onCreate({
              name: trimmedName,
              type,
              categoryId,
            });
            onCreated(channel);
          } catch (caughtError) {
            setError(getUserErrorMessage(caughtError, 'Ocurrió un error al crear el canal.'));
            setIsLoading(false);
          }
        }}
      >
        <label htmlFor="channel-type">Tipo de canal</label>
        <select
          id="channel-type"
          value={type}
          disabled={isLoading}
          onChange={(event) => setType(event.target.value as CreatableChannelType)}
        >
          <option value="TEXT">Canal de texto</option>
          <option value="VOICE">Canal de voz</option>
        </select>
        <label htmlFor="channel-name">Nombre del canal</label>
        <div className="channel-name-field">
          <span aria-hidden="true">{type === 'TEXT' ? '#' : '◖'}</span>
          <input
            autoComplete="off"
            disabled={isLoading}
            id="channel-name"
            maxLength={100}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder={type === 'TEXT' ? 'nuevo-canal' : 'Sala'}
            ref={inputRef}
            value={name}
          />
        </div>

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
              'Crear canal'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
