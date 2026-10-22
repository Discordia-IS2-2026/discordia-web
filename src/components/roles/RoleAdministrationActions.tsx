import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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
  children,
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
  children: ReactNode;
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
      <section className="role-default-section" aria-labelledby="role-default-title">
        <div className="role-default-copy">
          <h4 id="role-default-title">Rol predeterminado</h4>
          <p className="settings-hint">Los nuevos miembros recibirán automáticamente este rol.</p>
          {isDefault && <span className="role-default-badge">Predeterminado</span>}
        </div>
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
                    isDefault
                      ? `${role.name} ya no es el rol predeterminado`
                      : `${role.name} es ahora el rol predeterminado`,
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
        {pendingChanges && (
          <p className="settings-hint role-default-notice">
            Guardá o cancelá los cambios pendientes antes de cambiar el predeterminado.
          </p>
        )}
        {error && (
          <p className="form-error role-default-notice" role="alert">
            {error}
          </p>
        )}
      </section>
      {children}
      <section className="role-danger-section" aria-labelledby="role-danger-title">
        <div>
          <h4 id="role-danger-title">Eliminar rol</h4>
          <p className="settings-hint" id="role-danger-description">
            Elimina este rol, sus asignaciones y sus permisos específicos por canal. Esta acción no
            se puede deshacer.
          </p>
        </div>
        <button
          className="danger-button"
          type="button"
          disabled={
            saving || confirming || unavailable || pendingChanges || isDefault || !canDelete
          }
          aria-describedby={
            isDefault || !canDelete || pendingChanges
              ? 'role-delete-hint'
              : 'role-danger-description'
          }
          onClick={() => {
            onInteraction();
            setError(null);
            setConfirming(true);
          }}
        >
          Eliminar rol
        </button>
        {(isDefault || !canDelete || pendingChanges) && (
          <p className="settings-hint role-danger-notice" id="role-delete-hint">
            {isDefault
              ? 'Para eliminarlo, primero quitá o reemplazá el rol predeterminado.'
              : !canDelete
                ? 'No tenés autorización para eliminar este rol.'
                : 'Guardá o cancelá los cambios pendientes antes de eliminar el rol.'}
          </p>
        )}
      </section>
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
