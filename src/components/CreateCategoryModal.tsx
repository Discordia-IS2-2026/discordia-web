import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import type { Category, CreateCategoryInput } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';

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
  const requestClose = () => {
    if (
      !savingRef.current &&
      (!name.trim() || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
    )
      onClose();
  };
  const lightDismiss = useLightDismiss<HTMLDialogElement>(requestClose);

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
      {...lightDismiss}
      aria-labelledby="create-category-title"
      className="modal create-category-modal"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <h2 id="create-category-title">Crear categoría</h2>
      <p>Organiza los canales de tu servidor en una categoría.</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (savingRef.current) return;
          const trimmedName = name.trim();
          if (!trimmedName || trimmedName.length > 100) {
            setError('Escribe un nombre de categoría de 1 a 100 caracteres.');
            return;
          }
          savingRef.current = true;
          setIsSaving(true);
          setError(null);
          try {
            onCreated(await onCreate({ name: trimmedName }));
          } catch (caughtError) {
            setError(getUserErrorMessage(caughtError, 'No se pudo crear la categoría.'));
          } finally {
            savingRef.current = false;
            setIsSaving(false);
          }
        }}
      >
        <label htmlFor="category-name">Nombre de la categoría</label>
        <input
          id="category-name"
          autoComplete="off"
          maxLength={100}
          required
          disabled={isSaving}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Comunidad"
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="secondary-button"
            disabled={isSaving}
            onClick={requestClose}
            type="button"
          >
            Cancelar
          </button>
          <button className="primary-button" disabled={isSaving || !name.trim()} type="submit">
            {isSaving ? 'Creando...' : 'Crear categoría'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
