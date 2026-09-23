import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '../api/userError';

import type { Channel, ChannelType, CreateChannelInput } from '../types/server';

interface CreateChannelModalProps {
  type: ChannelType;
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
  const [type, setType] = useState<ChannelType>(initialType);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const typeLabel = type === 'TEXT' ? 'Text channel' : 'Voice channel';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
        aria-labelledby="create-channel-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-icon channel-modal-icon" aria-hidden="true">
          {type === 'TEXT' ? '#' : '◖'}
        </div>
        <h2 id="create-channel-title">Create Channel</h2>
        <p>Add a new place for your community to connect.</p>

        <div className="channel-type-summary">
          <span>{type === 'TEXT' ? '#' : '◖'}</span>
          <div>
            <strong>{typeLabel}</strong>
            <small>
              {type === 'TEXT' ? 'Send messages and share updates' : 'Talk together with voice'}
            </small>
          </div>
        </div>

        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const trimmedName = name.trim();

            if (!trimmedName) {
              setError('Enter a name for the channel.');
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
              setError(
                getUserErrorMessage(caughtError, 'Something went wrong while creating the channel.'),
              );
              setIsLoading(false);
            }
          }}
        >
          <label htmlFor="channel-type">Channel type</label>
          <select
            id="channel-type"
            value={type}
            disabled={isLoading}
            onChange={(event) => setType(event.target.value as ChannelType)}
          >
            <option value="TEXT">Text channel</option>
            <option value="VOICE">Voice channel</option>
          </select>
          <label htmlFor="channel-name">Channel name</label>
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
              placeholder={type === 'TEXT' ? 'new-channel' : 'Lounge'}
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
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button" disabled={isLoading || !name.trim()} type="submit">
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Creating...
                </>
              ) : (
                'Create channel'
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
