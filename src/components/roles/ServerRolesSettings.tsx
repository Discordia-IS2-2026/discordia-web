import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { getRoleManagementErrorMessage, useRoleManagement } from '@discordia/core';
import { RolePermissionsEditor } from './RolePermissionsEditor';
import { RoleHierarchyList } from './RoleHierarchyList';
import { useRoleOrder } from '../../hooks/useRoleOrder';

export function ServerRolesSettings({
  serverId,
  leaveGuard,
}: {
  serverId: string;
  leaveGuard: MutableRefObject<() => boolean>;
}) {
  const { context, roles, isLoading, error, reload, createRole, updatePermissions, reorderRoles } =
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
  const order = useRoleOrder(
    serverId,
    context,
    roles,
    editorStatus.busy || creating || isLoading || !!error,
    reorderRoles,
    reload,
  );
  const editorDirty = editorStatus.dirty || (showCreate && name.length > 0);
  const dirty = editorDirty || order.dirty;
  const busy = editorStatus.busy || creating || order.saving;
  const statusChanged = useCallback(
    (status: { dirty: boolean; busy: boolean }) => setEditorStatus(status),
    [],
  );
  const canLeave = useCallback(
    () => !busy && (!dirty || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?')),
    [busy, dirty],
  );
  // Selecting another role keeps the order draft; only the editor's own draft can be lost.
  const canChangeEditor = () =>
    !busy && (!editorDirty || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'));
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
      <p
        className={`role-order-announcement${order.dirty ? ' visually-hidden' : ''}`}
        role="status"
        aria-live="polite"
      >
        {order.announcement}
      </p>
      {order.dirty && (
        <div className="role-order-draft">
          <div className="role-order-copy">
            <strong>Tenés cambios de orden sin guardar.</strong>
            <span>La jerarquía puede afectar los permisos efectivos.</span>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={order.cancel}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy || isLoading || !!error || order.stale}
              onClick={() => void order.save()}
            >
              {order.saving ? 'Guardando orden…' : 'Guardar orden'}
            </button>
          </div>
          {(order.error || order.stale || error) && (
            <div className="role-order-recovery">
              {order.stale && !order.saving && (
                <p className="form-error" role="alert">
                  Los roles o sus capacidades cambiaron en el servidor. Cargá el orden actualizado
                  antes de guardar.
                </p>
              )}
              {order.error && (
                <p className="form-error" role="alert">
                  {order.error}
                </p>
              )}
              <button
                type="button"
                className="secondary-button"
                disabled={busy || isLoading}
                onClick={() => void order.recover()}
              >
                Cargar orden actualizado
              </button>
            </div>
          )}
        </div>
      )}
      <div className="roles-settings-layout">
        <div className="role-list-pane">
          {context?.actor.canCreateRoles && (
            <button
              className="primary-button"
              type="button"
              disabled={busy || isLoading || Boolean(error) || order.dirty}
              onClick={() => {
                if (!canChangeEditor()) return;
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
                if (
                  creatingRef.current ||
                  order.dirty ||
                  !context?.actor.canCreateRoles ||
                  isLoading ||
                  error
                )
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
                disabled={creating || order.dirty}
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
                    if (canChangeEditor()) {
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
                    creating ||
                    order.dirty ||
                    isLoading ||
                    Boolean(error) ||
                    !context?.actor.canCreateRoles
                  }
                >
                  {creating ? 'Creando…' : 'Confirmar creación'}
                </button>
              </div>
            </form>
          )}
          {!isLoading && !error && roles.length === 0 && <p>No hay roles en este servidor.</p>}
          <RoleHierarchyList
            roles={order.dirty ? (order.base?.roles ?? roles) : roles}
            context={context}
            ids={order.ids}
            selectedId={selectedId}
            disabled={busy}
            canMove={order.canMove}
            onMove={order.move}
            onSelect={(id) => {
              if (id === selectedId || !canChangeEditor()) return;
              setSelectedId(id);
              setShowCreate(false);
              setName('');
              setCreateError(null);
              setNotice(null);
              setEditorStatus({ dirty: false, busy: false });
            }}
          />
        </div>
        {selected ? (
          <RolePermissionsEditor
            key={`${serverId}:${selected.id}`}
            role={selected}
            capabilities={managed?.capabilities}
            unavailable={isLoading || Boolean(error) || order.dirty || order.saving}
            onSave={(permissions) => updatePermissions(selected.id, permissions)}
            onStatusChange={statusChanged}
            onBack={() => {
              if (canChangeEditor()) {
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
