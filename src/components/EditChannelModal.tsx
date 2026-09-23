import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '../api/userError';

import type { Category, Channel, UpdateChannelInput } from '../types/server';

interface EditChannelModalProps {
  channel: Channel;
  categories: Category[];
  onClose: () => void;
  onSave: (input: UpdateChannelInput) => Promise<Channel>;
  onSaved: (channel: Channel) => void;
  onDelete: () => void;
}

export function EditChannelModal({
  channel,
  categories,
  onClose,
  onSave,
  onSaved,
  onDelete,
}: EditChannelModalProps) {
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic ?? '');
  const [categoryId, setCategoryId] = useState(channel.categoryId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const savingRef = useRef(false);
  const hasChanges =
    name.trim() !== channel.name ||
    topic !== (channel.topic ?? '') ||
    categoryId !== (channel.categoryId ?? '');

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
      aria-labelledby="edit-channel-title"
      className="modal edit-channel-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!savingRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="edit-channel-title">Edit Channel</h2>
      <p>Update the channel name, topic and category.</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (savingRef.current || !hasChanges) return;
          const trimmedName = name.trim();
          if (!trimmedName || trimmedName.length > 100 || topic.length > 1024) {
            setError('Enter a name of 1–100 characters and a topic of at most 1024 characters.');
            return;
          }
          const input: UpdateChannelInput = {};
          if (trimmedName !== channel.name) input.name = trimmedName;
          if (topic !== (channel.topic ?? '')) input.topic = topic || null;
          if (categoryId !== (channel.categoryId ?? '')) input.categoryId = categoryId || null;
          savingRef.current = true;
          setIsSaving(true);
          setError(null);
          try {
            onSaved(await onSave(input));
          } catch (caughtError) {
            setError(
              getUserErrorMessage(caughtError, 'Could not update the channel.'),
            );
          } finally {
            savingRef.current = false;
            setIsSaving(false);
          }
        }}
      >
        <label htmlFor="edit-channel-name">Channel name</label>
        <input
          autoComplete="off"
          disabled={isSaving}
          id="edit-channel-name"
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
        <label htmlFor="edit-channel-topic">Channel topic</label>
        <textarea
          aria-describedby="edit-channel-topic-hint"
          disabled={isSaving}
          id="edit-channel-topic"
          maxLength={1024}
          onChange={(event) => setTopic(event.target.value)}
          rows={4}
          value={topic}
        />
        <p id="edit-channel-topic-hint">Leave empty to remove the topic. {topic.length}/1024</p>
        <label htmlFor="edit-channel-category">Category</label>
        <select
          id="edit-channel-category"
          disabled={isSaving}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">No category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="secondary-button" disabled={isSaving} onClick={onClose} type="button">
            Cancel
          </button>
          <button
            className="primary-button"
            disabled={isSaving || !name.trim() || !hasChanges}
            type="submit"
          >
            {isSaving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
      <div className="channel-danger-zone">
        <button className="danger-button" disabled={isSaving} onClick={onDelete} type="button">
          Delete channel
        </button>
      </div>
    </dialog>
  );
}
