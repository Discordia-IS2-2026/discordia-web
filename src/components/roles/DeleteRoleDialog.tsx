import { useEffect, useRef, useState } from 'react';
import { getRoleManagementErrorMessage, useRoleMembers } from '@discordia/core';
import type { ServerRole } from '@discordia/core';

/** Sensitive confirmation: intentionally no useLightDismiss/backdrop handler. */
export function DeleteRoleDialog({
  role,
  onClose,
  onDelete,
}: {
  role: ServerRole;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const count = useRoleMembers(role.serverId, role.id, true, 1);
  const dialog = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef(document.activeElement);
  const locked = useRef(false);
  const mounted = useRef(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    const element = dialog.current,
      previous = previousFocus.current;
    element?.showModal();
    return () => {
      mounted.current = false;
      element?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <dialog
      className="modal role-delete-dialog"
      ref={dialog}
      aria-labelledby="delete-role-title"
      aria-describedby="delete-role-description"
      aria-busy={saving}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!locked.current) onClose();
      }}
    >
      <h2 id="delete-role-title">
        Eliminar rol «<span className="role-delete-name">{role.name}</span>»
      </h2>
      <div id="delete-role-description">
        {count.total !== null && (
          <p>
            <strong>
              {count.total} {count.total === 1 ? 'miembro' : 'miembros'}
            </strong>{' '}
            {count.total === 1 ? 'tiene' : 'tienen'} este rol asignado directamente.
          </p>
        )}
        <p>
          Perderán el rol y los permisos que reciban exclusivamente de él. También se eliminarán sus
          overrides de permisos por canal.
        </p>
        <p className="role-delete-secondary">
          Esta acción no se puede deshacer. La cantidad es informativa y puede cambiar antes de
          confirmar.
        </p>
      </div>
      {count.loading && <p role="status">Consultando cantidad de miembros…</p>}
      {count.error && (
        <div role="alert" className="form-error">
          <p>{count.error}</p>
          <button type="button" className="secondary-button" onClick={() => void count.reload()}>
            Reintentar conteo
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          autoFocus
          className="secondary-button"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          Cancelar
        </button>
        <button
          className="danger-button"
          type="button"
          disabled={saving || count.loading || count.total === null || !!count.error}
          onClick={async () => {
            if (locked.current || count.total === null || count.error) return;
            locked.current = true;
            setSaving(true);
            setError(null);
            try {
              await onDelete();
              if (mounted.current) onClose();
            } catch (caught) {
              if (mounted.current)
                setError(
                  getRoleManagementErrorMessage(
                    caught,
                    'No pudimos eliminar el rol. Intentá de nuevo.',
                  ),
                );
            } finally {
              locked.current = false;
              if (mounted.current) setSaving(false);
            }
          }}
        >
          {saving ? 'Eliminando…' : 'Eliminar rol'}
        </button>
      </div>
    </dialog>
  );
}
