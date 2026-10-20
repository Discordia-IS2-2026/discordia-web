import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import {
  getRoleManagementErrorMessage,
  SERVER_PERMISSIONS,
  useRoleManagement,
} from '@discordia/core';
import type { ServerPermission } from '@discordia/core';
import { RolePermissionsEditor } from './RolePermissionsEditor';
import { permissionLabels } from './permissionLabels';

export function ServerRolesSettings({
  serverId,
  leaveGuard,
}: {
  serverId: string;
  leaveGuard: MutableRefObject<() => boolean>;
}) {
  const { context, roles, isLoading, error, reload, createRole, updatePermissions } =
    useRoleManagement(serverId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editorStatus, setEditorStatus] = useState({ dirty: false, busy: false });
  const creatingRef = useRef(false);
  const mounted = useRef(true);
  const dirty = editorStatus.dirty || (showCreate && name.length > 0);
  const busy = editorStatus.busy || creating;
  const statusChanged = useCallback(
    (status: { dirty: boolean; busy: boolean }) => setEditorStatus(status),
    [],
  );
  const canLeave = useCallback(
    () => !busy && (!dirty || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?')),
    [busy, dirty],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    leaveGuard.current = canLeave;
    return () => {
      leaveGuard.current = () => true;
    };
  }, [canLeave, leaveGuard]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  const selected = roles.find((role) => role.serverId === serverId && role.id === selectedId);
  const managed = context?.roles.find(
    (role) => role.id === selected?.id && role.serverId === serverId,
  );

  return (
    <section
      className="roles-settings-panel"
      aria-labelledby="roles-settings-title"
      data-mobile-editor={Boolean(selected)}
    >
      <h3 id="roles-settings-title">Roles del servidor</h3>
      {error && (
        <div className="form-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="secondary-button"
            disabled={busy || isLoading}
            onClick={() => void reload()}
          >
            Reintentar carga de roles
          </button>
        </div>
      )}
      {isLoading && (
        <p role="status">{context ? 'Actualizando capacidades…' : 'Cargando roles…'}</p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="roles-settings-layout">
        <div className="role-list-pane">
          {context?.actor.canCreateRoles && (
            <button
              className="primary-button"
              type="button"
              disabled={busy || isLoading || Boolean(error)}
              onClick={() => {
                if (!canLeave()) return;
                setSelectedId(null);
                setEditorStatus({ dirty: false, busy: false });
                setShowCreate(true);
                setName('');
                setNotice(null);
                setCreateError(null);
              }}
            >
              Crear rol
            </button>
          )}
          {showCreate && (
            <form
              className="role-create-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const trimmed = name.trim();
                if (!trimmed || trimmed.length > 100) {
                  setCreateError('El nombre debe tener entre 1 y 100 caracteres.');
                  return;
                }
                if (creatingRef.current || !context?.actor.canCreateRoles || isLoading || error)
                  return;
                creatingRef.current = true;
                setCreating(true);
                setCreateError(null);
                try {
                  const role = await createRole(trimmed);
                  if (!mounted.current) return;
                  setName('');
                  setShowCreate(false);
                  setSelectedId(role.id);
                  setNotice('Rol creado.');
                } catch (caught) {
                  if (mounted.current)
                    setCreateError(
                      getRoleManagementErrorMessage(caught, 'No pudimos crear el rol.'),
                    );
                } finally {
                  creatingRef.current = false;
                  if (mounted.current) setCreating(false);
                }
              }}
            >
              <label htmlFor="new-role-name">Nombre del nuevo rol</label>
              <input
                id="new-role-name"
                autoFocus
                required
                maxLength={100}
                value={name}
                disabled={creating}
                onChange={(event) => setName(event.target.value)}
              />
              {createError && (
                <p className="form-error" role="alert">
                  {createError}
                </p>
              )}
              <div className="modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={creating}
                  onClick={() => {
                    if (canLeave()) {
                      setShowCreate(false);
                      setName('');
                      setCreateError(null);
                    }
                  }}
                >
                  Cancelar creación
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={
                    creating || isLoading || Boolean(error) || !context?.actor.canCreateRoles
                  }
                >
                  {creating ? 'Creando…' : 'Confirmar creación'}
                </button>
              </div>
            </form>
          )}
          {!isLoading && !error && roles.length === 0 && <p>No hay roles en este servidor.</p>}
          <nav aria-label="Roles del servidor">
            <ul className="server-role-list">
              {[...roles]
                .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id))
                .map((role) => (
                  <li key={role.id}>
                    <button
                      type="button"
                      aria-pressed={role.id === selectedId}
                      disabled={busy}
                      onClick={() => {
                        if (role.id === selectedId || !canLeave()) return;
                        setSelectedId(role.id);
                        setShowCreate(false);
                        setName('');
                        setCreateError(null);
                        setNotice(null);
                        setEditorStatus({ dirty: false, busy: false });
                      }}
                    >
                      <strong>{role.name}</strong>
                      <span>
                        {role.permissions.length
                          ? role.permissions
                              .map((permission) =>
                                SERVER_PERMISSIONS.some((known) => known === permission)
                                  ? permissionLabels[permission as ServerPermission].title
                                  : permission,
                              )
                              .join(' · ')
                          : 'Sin permisos'}
                      </span>
                      {context &&
                        !context.roles.find((item) => item.id === role.id)?.capabilities
                          .canEditPermissions && <small>Solo lectura</small>}
                    </button>
                  </li>
                ))}
            </ul>
          </nav>
        </div>
        {selected ? (
          <RolePermissionsEditor
            key={`${serverId}:${selected.id}`}
            role={selected}
            capabilities={managed?.capabilities}
            unavailable={isLoading || Boolean(error)}
            onSave={(permissions) => updatePermissions(selected.id, permissions)}
            onStatusChange={statusChanged}
            onBack={() => {
              if (canLeave()) {
                setSelectedId(null);
                setEditorStatus({ dirty: false, busy: false });
              }
            }}
          />
        ) : (
          <p className="role-editor-empty">Seleccioná un rol para ver sus permisos generales.</p>
        )}
      </div>
    </section>
  );
}
