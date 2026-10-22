import { useEffect, useRef, useState } from 'react';
import { getRoleManagementErrorMessage } from '@discordia/core';
import type { ServerRole } from '@discordia/core';
import { DeleteRoleDialog } from './DeleteRoleDialog';

export function RoleAdministrationActions({
  role,
  isDefault,
  isOwner,
  canDelete,
  unavailable,
  pendingChanges,
  setDefaultRole,
  deleteRole,
  onBusyChange,
  onSuccess,
  onInteraction,
}: {
  role: ServerRole;
  isDefault: boolean;
  isOwner: boolean;
  canDelete: boolean;
  unavailable: boolean;
  pendingChanges: boolean;
  setDefaultRole: (id: string | null) => Promise<void>;
  deleteRole: (id: string) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  onSuccess: (message: string) => void;
  onInteraction: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    onBusyChange(saving || confirming);
  }, [onBusyChange, saving, confirming]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onBusyChange(false);
    };
  }, [onBusyChange]);
  return (
    <div className="role-administration-actions">
      {isDefault && <span className="role-default-badge">Predeterminado</span>}
      <p className="settings-hint">
        El rol predeterminado se asigna automáticamente a nuevos miembros. No cambia las
        asignaciones actuales.
      </p>
      <div className="modal-actions">
        {isOwner && (
          <button
            type="button"
            className="secondary-button"
            disabled={saving || confirming || unavailable || pendingChanges}
            onClick={async () => {
              if (locked.current) return;
              locked.current = true;
              setSaving(true);
              setError(null);
              onInteraction();
              try {
                await setDefaultRole(isDefault ? null : role.id);
                if (mounted.current)
                  onSuccess(
                    isDefault ? 'Rol predeterminado quitado' : 'Rol predeterminado actualizado',
                  );
              } catch (caught) {
                if (mounted.current)
                  setError(
                    getRoleManagementErrorMessage(
                      caught,
                      'No pudimos actualizar el rol predeterminado.',
                    ),
                  );
              } finally {
                locked.current = false;
                if (mounted.current) setSaving(false);
              }
            }}
          >
            {saving
              ? 'Guardando predeterminado…'
              : isDefault
                ? 'Quitar como predeterminado'
                : 'Establecer como predeterminado'}
          </button>
        )}
        <button
          className="danger-button"
          type="button"
          disabled={
            saving || confirming || unavailable || pendingChanges || isDefault || !canDelete
          }
          aria-describedby="role-delete-hint"
          onClick={() => {
            onInteraction();
            setError(null);
            setConfirming(true);
          }}
        >
          Eliminar rol
        </button>
      </div>
      <p className="settings-hint" id="role-delete-hint">
        {isDefault
          ? 'Para eliminarlo, primero quitá o reemplazá el rol predeterminado.'
          : !canDelete
            ? 'No tenés autorización para eliminar este rol.'
            : 'Eliminar un rol también quita sus asignaciones y overrides.'}
      </p>
      {pendingChanges && (
        <p className="settings-hint">
          Guardá o cancelá los cambios pendientes antes de configurar el predeterminado o eliminar
          el rol.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <DeleteRoleDialog
          role={role}
          onClose={() => setConfirming(false)}
          onDelete={() => deleteRole(role.id)}
        />
      )}
    </div>
  );
}
