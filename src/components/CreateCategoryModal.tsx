import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '../api/userError';

import type { Category, CreateCategoryInput } from '../types/server';

interface CreateCategoryModalProps {
  onClose: () => void;
  onCreate: (input: CreateCategoryInput) => Promise<Category>;
  onCreated: (category: Category) => void;
}

export function CreateCategoryModal({ onClose, onCreate, onCreated }: CreateCategoryModalProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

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
      aria-labelledby="create-category-title"
      className="modal create-category-modal"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        if (!savingRef.current) onClose();
      }}
    >
      <h2 id="create-category-title">Create Category</h2>
      <p>Organize your server channels into a category.</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (savingRef.current) return;
          const trimmedName = name.trim();
          if (!trimmedName || trimmedName.length > 100) {
            setError('Enter a category name of 1–100 characters.');
            return;
          }
          savingRef.current = true;
          setIsSaving(true);
          setError(null);
          try {
            onCreated(await onCreate({ name: trimmedName }));
          } catch (caughtError) {
            setError(
              getUserErrorMessage(caughtError, 'Could not create the category.'),
            );
          } finally {
            savingRef.current = false;
            setIsSaving(false);
          }
        }}
      >
        <label htmlFor="category-name">Category name</label>
        <input
          id="category-name"
          autoComplete="off"
          maxLength={100}
          required
          disabled={isSaving}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Community"
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="secondary-button" disabled={isSaving} onClick={onClose} type="button">
            Cancel
          </button>
          <button className="primary-button" disabled={isSaving || !name.trim()} type="submit">
            {isSaving ? 'Creating...' : 'Create category'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
