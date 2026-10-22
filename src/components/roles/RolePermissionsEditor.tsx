import { useEffect, useRef, useState } from 'react';
import { SERVER_PERMISSIONS, getRoleManagementErrorMessage } from '@discordia/core';
import type { RoleManagementCapabilities, ServerRole } from '@discordia/core';
import { permissionLabels } from './permissionLabels';

const equalPermissions = (a: string[], b: string[]) =>
  JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

export function RolePermissionsEditor({
  role,
  capabilities,
  unavailable,
  onSave,
  onStatusChange,
  onBack,
  onSuccess,
  onInteraction,
  embedded = false,
}: {
  role: ServerRole;
  capabilities?: RoleManagementCapabilities;
  unavailable: boolean;
  onSave: (permissions: string[]) => Promise<ServerRole>;
  onStatusChange: (status: { dirty: boolean; busy: boolean }) => void;
  onBack: () => void;
  onSuccess?: () => void;
  onInteraction?: () => void;
  /** The enclosing role settings editor supplies the shared title and mobile back button. */
  embedded?: boolean;
}) {
  const [baseline, setBaseline] = useState(role.permissions);
  const [draft, setDraft] = useState(role.permissions);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = !equalPermissions(draft, baseline);
  const remoteChanged = !equalPermissions(role.permissions, baseline);
  const unknown = role.permissions.filter(
    (permission) => !SERVER_PERMISSIONS.some((known) => known === permission),
  );
  const editable = capabilities?.canEditPermissions === true;
  const requiredMissing =
    capabilities?.requiredPermissions.some((permission) => !draft.includes(permission)) ?? false;

  useEffect(() => {
    mounted.current = true;
    heading.current?.focus();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    onStatusChange({ dirty, busy: saving });
  }, [dirty, saving, onStatusChange]);
  useEffect(() => {
    if (!dirty && !saving) {
      setBaseline(role.permissions);
      setDraft(role.permissions);
    }
  }, [role.permissions, dirty, saving]);

  return (
    <section className="role-permissions-editor" aria-labelledby="role-editor-title">
      {!embedded && (
        <>
          <button
            className="secondary-button roles-mobile-back"
            type="button"
            disabled={saving}
            onClick={onBack}
          >
            Volver a roles
          </button>
          <h3 id="role-editor-title" tabIndex={-1} ref={heading}>
            {role.name}
          </h3>
        </>
      )}
      <p>
        Permisos generales del rol. Los permisos específicos de cada canal pueden cambiar el acceso
        final.
      </p>
      {!editable && (
        <p className="settings-hint">
          Este rol está en modo lectura. No tenés autorización para editarlo o sus capacidades aún
          no están disponibles.
        </p>
      )}
      {dirty && <p role="status">Tenés cambios sin guardar.</p>}
      {dirty && remoteChanged && !saving && (
        <p className="form-error" role="alert">
          Los permisos de este rol cambiaron en el servidor. Cancelá para cargar la versión actual
          antes de editarla.
        </p>
      )}
      {unknown.length > 0 && (
        <p className="form-error" role="alert">
          Este rol tiene permisos que esta versión no reconoce. No se eliminarán automáticamente;
          actualizá la aplicación antes de guardar.
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            savingRef.current ||
            !dirty ||
            !editable ||
            unavailable ||
            remoteChanged ||
            requiredMissing ||
            unknown.length > 0
          )
            return;
          savingRef.current = true;
          setSaving(true);
          setError(null);
          onInteraction?.();
          try {
            const updated = await onSave([...new Set(draft)].sort());
            if (!mounted.current) return;
            setBaseline(updated.permissions);
            setDraft(updated.permissions);
            onSuccess?.();
          } catch (caught) {
            if (mounted.current)
              setError(
                getRoleManagementErrorMessage(
                  caught,
                  'No pudimos guardar los permisos. Tus cambios siguen en el editor.',
                ),
              );
          } finally {
            savingRef.current = false;
            if (mounted.current) setSaving(false);
          }
        }}
      >
        <fieldset disabled={saving || unavailable || !editable}>
          <legend>Permisos del rol</legend>
          {SERVER_PERMISSIONS.map((permission) => {
            const required = capabilities?.requiredPermissions.includes(permission) ?? false;
            const selectable = capabilities?.selectablePermissions.includes(permission) ?? false;
            return (
              <label className="role-permission-option" key={permission}>
                <input
                  type="checkbox"
                  checked={draft.includes(permission)}
                  disabled={required || !selectable}
                  aria-labelledby={`permission-${permission}-title`}
                  aria-describedby={`permission-${permission}-description`}
                  onChange={(event) => {
                    setDraft((current) =>
                      event.target.checked
                        ? [...current, permission]
                        : current.filter((item) => item !== permission),
                    );
                    setError(null);
                    onInteraction?.();
                  }}
                />
                <span className="role-permission-content">
                  <strong className="role-permission-title" id={`permission-${permission}-title`}>
                    {permissionLabels[permission].title}
                  </strong>
                  {required && <span className="role-permission-required">Obligatorio</span>}
                  <span
                    className="role-permission-description"
                    id={`permission-${permission}-description`}
                  >
                    {permissionLabels[permission].description}
                    {required
                      ? ' Este permiso debe permanecer en tu rol.'
                      : !selectable && editable
                        ? ' No podés conceder este permiso.'
                        : ''}
                  </span>
                </span>
              </label>
            );
          })}
          {unknown.map((permission) => (
            <label className="role-permission-option" key={permission}>
              <input type="checkbox" checked disabled readOnly />
              <span className="role-permission-content">Permiso no reconocido: {permission}</span>
            </label>
          ))}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={saving || !dirty}
            onClick={() => {
              setDraft(role.permissions);
              setBaseline(role.permissions);
              setError(null);
              onInteraction?.();
            }}
          >
            Cancelar cambios
          </button>
          <button
            className="primary-button"
            type="submit"
            disabled={
              saving ||
              unavailable ||
              !editable ||
              !dirty ||
              remoteChanged ||
              requiredMissing ||
              unknown.length > 0
            }
          >
            {saving ? 'Guardando…' : 'Guardar permisos'}
          </button>
        </div>
      </form>
    </section>
  );
}
