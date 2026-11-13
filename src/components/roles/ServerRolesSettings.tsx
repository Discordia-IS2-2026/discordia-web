import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { ApiError, getRoleManagementErrorMessage, useRoleManagement } from '@discordia/core';
import { RolePermissionsEditor } from './RolePermissionsEditor';
import { RoleHierarchyList } from './RoleHierarchyList';
import { useRoleOrder } from '../../hooks/useRoleOrder';
import { useRoleSuccessToast } from '../../hooks/useRoleSuccessToast';
import { RoleAdministrationActions } from './RoleAdministrationActions';
import { RoleMembersPanel } from './RoleMembersPanel';

/** Keep visited member pages mounted while switching tabs, just like the permissions draft. */
function RoleMembersTab({
  active,
  serverId,
  roleId,
  name,
}: {
  active: boolean;
  serverId: string;
  roleId: string;
  name: string;
}) {
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  return (
    <div
      id="role-members-panel"
      role="tabpanel"
      aria-labelledby="role-members-tab"
      hidden={!active}
    >
      {(active || visited) && <RoleMembersPanel serverId={serverId} roleId={roleId} name={name} />}
    </div>
  );
}

export function ServerRolesSettings({
  serverId,
  leaveGuard,
}: {
  serverId: string;
  leaveGuard: MutableRefObject<() => boolean>;
}) {
  const {
    context,
    roles,
    isLoading,
    error,
    reload,
    createRole,
    updatePermissions,
    reorderRoles,
    setDefaultRole,
    deleteRole,
  } = useRoleManagement(serverId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roleTab, setRoleTab] = useState<'permissions' | 'members'>('permissions');
  const [administrationBusy, setAdministrationBusy] = useState(false);
  const [administrationError, setAdministrationError] = useState<string | null>(null);
  const scope = useRef(serverId);
  scope.current = serverId;
  const latestRoles = useRef(roles);
  latestRoles.current = roles;
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const toast = useRoleSuccessToast(serverId);
  const [editorStatus, setEditorStatus] = useState({ dirty: false, busy: false });
  const creatingRef = useRef(false);
  const mounted = useRef(true);
  const refreshing = isLoading && context !== null;
  const [refreshIndicatorServer, setRefreshIndicatorServer] = useState<string | null>(null);
  useEffect(() => {
    setRefreshIndicatorServer(null);
    if (!refreshing) return;
    const timer = window.setTimeout(() => setRefreshIndicatorServer(serverId), 300);
    return () => window.clearTimeout(timer);
  }, [refreshing, serverId]);
  const order = useRoleOrder(
    serverId,
    context,
    roles,
    editorStatus.busy || administrationBusy || creating || isLoading || !!error,
    reorderRoles,
    reload,
    toast.clear,
    toast.show,
  );
  const editorDirty = editorStatus.dirty || (showCreate && name.length > 0);
  const dirty = editorDirty || order.dirty;
  const busy = editorStatus.busy || administrationBusy || creating || order.saving;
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
  const roleHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    roleHeading.current?.focus();
  }, [selected?.id]);
  const managed = context?.roles.find(
    (role) => role.id === selected?.id && role.serverId === serverId,
  );
  const canReadMembers = Boolean(
    context &&
    (context.actor.isOwner ||
      context.actor.hasAdministratorRole ||
      context.actor.hasManageRolesPermission),
  );

  useEffect(() => {
    if (!canReadMembers) setRoleTab('permissions');
  }, [canReadMembers]);

  useEffect(() => {
    // External deletions/404 refreshes cannot leave an editor attached to a vanished role.
    if (context && !isLoading && selectedId && !roles.some((role) => role.id === selectedId)) {
      setSelectedId(roles[0]?.id ?? null);
      setEditorStatus({ dirty: false, busy: false });
      setRoleTab('permissions');
    }
  }, [context, isLoading, roles, selectedId]);

  return (
    <section
      className="roles-settings-panel"
      aria-labelledby="roles-settings-title"
      data-mobile-editor={Boolean(selected)}
    >
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 id="roles-settings-title" className="text-2xl font-extrabold">
              Roles del servidor
            </h2>
            <span
              className="role-capabilities-status"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {refreshing && refreshIndicatorServer === serverId && (
                <>
                  <span className="role-capabilities-spinner" aria-hidden="true" />
                  <span className="visually-hidden">Actualizando capacidades…</span>
                </>
              )}
            </span>
          </div>
          <p className="mt-1 text-sm text-fg-subtle">Jerarquía y permisos de cada rol.</p>
        </div>
      </div>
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
      {administrationError && (
        <p role="alert" className="form-error">
          {administrationError}
        </p>
      )}
      {isLoading && !context && <p role="status">Cargando roles…</p>}
      <p className="role-order-announcement visually-hidden" role="status" aria-live="polite">
        {order.announcement}
      </p>
      <div
        className="role-order-toast-container"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {toast.notification && (
          <div key={toast.notification.id} className="mention-toast role-order-toast">
            {toast.notification.message}
          </div>
        )}
      </div>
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
      <div className="roles-settings-layout" aria-busy={isLoading}>
        <section className="role-list-pane roles-card" aria-labelledby="roles-hierarchy-title">
          <div className="roles-card-header">
            <div className="min-w-0">
              <h3 id="roles-hierarchy-title" className="text-sm font-bold">
                Jerarquía
              </h3>
              <p className="mt-1 text-xs leading-5 text-fg-subtle">
                Los roles de más arriba pueden gestionar a los de abajo. Arrastralos o usá las
                flechas para reordenar, y elegí uno para editar sus permisos.
              </p>
            </div>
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
                  toast.clear();
                  setCreateError(null);
                }}
              >
                Crear rol
              </button>
            )}
          </div>
          {showCreate && (
            <form
              className="role-create-form"
              onSubmit={async (event) => {
                event.preventDefault();
                toast.clear();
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
                  setRoleTab('permissions');
                  toast.show('Rol creado');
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
              setRoleTab('permissions');
              setAdministrationError(null);
              setShowCreate(false);
              setName('');
              setCreateError(null);
              setEditorStatus({ dirty: false, busy: false });
            }}
          />
        </section>
        {selected ? (
          <div className="role-editor-pane roles-card" key={`${serverId}:${selected.id}`}>
            <header className="role-editor-header">
              <button
                type="button"
                className="secondary-button roles-mobile-back"
                disabled={busy}
                onClick={() => {
                  if (canChangeEditor()) {
                    setSelectedId(null);
                    setEditorStatus({ dirty: false, busy: false });
                    setRoleTab('permissions');
                  }
                }}
              >
                Volver a roles
              </button>
              <h3 id="role-editor-title" tabIndex={-1} ref={roleHeading}>
                {selected.name}
              </h3>
            </header>
            <RoleAdministrationActions
              role={selected}
              isDefault={context?.defaultRoleId === selected.id}
              isOwner={context?.actor.isOwner === true}
              canDelete={managed?.capabilities.canEditPermissions === true}
              unavailable={isLoading || !!error || editorStatus.busy || creating || order.saving}
              pendingChanges={dirty}
              setDefaultRole={setDefaultRole}
              deleteRole={async (id) => {
                setAdministrationError(null);
                try {
                  await deleteRole(id);
                  if (!mounted.current || scope.current !== serverId) return;
                  setSelectedId(latestRoles.current.find((role) => role.id !== id)?.id ?? null);
                  setEditorStatus({ dirty: false, busy: false });
                  setRoleTab('permissions');
                  toast.show('Rol eliminado');
                } catch (caught) {
                  if (
                    mounted.current &&
                    scope.current === serverId &&
                    caught instanceof ApiError &&
                    caught.status === 404
                  )
                    setAdministrationError(
                      getRoleManagementErrorMessage(caught, 'No pudimos eliminar el rol.'),
                    );
                  throw caught;
                }
              }}
              onBusyChange={setAdministrationBusy}
              onSuccess={toast.show}
              onInteraction={toast.clear}
            >
              <nav
                className="role-editor-tabs"
                role="tablist"
                aria-label="Secciones del rol"
                onKeyDown={(event) => {
                  if (
                    !canReadMembers ||
                    !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
                  )
                    return;
                  event.preventDefault();
                  const next =
                    event.key === 'Home'
                      ? 'permissions'
                      : event.key === 'End'
                        ? 'members'
                        : roleTab === 'permissions'
                          ? 'members'
                          : 'permissions';
                  setRoleTab(next);
                  event.currentTarget
                    .querySelector<HTMLButtonElement>(`#role-${next}-tab`)
                    ?.focus();
                }}
              >
                <button
                  id="role-permissions-tab"
                  role="tab"
                  aria-controls="role-permissions-panel"
                  tabIndex={roleTab === 'permissions' ? 0 : -1}
                  type="button"
                  aria-selected={roleTab === 'permissions'}
                  onClick={() => setRoleTab('permissions')}
                >
                  Permisos
                </button>
                {canReadMembers && (
                  <button
                    id="role-members-tab"
                    role="tab"
                    aria-controls="role-members-panel"
                    tabIndex={roleTab === 'members' ? 0 : -1}
                    type="button"
                    aria-selected={roleTab === 'members'}
                    onClick={() => setRoleTab('members')}
                  >
                    Miembros
                  </button>
                )}
              </nav>
              <div
                id="role-permissions-panel"
                role="tabpanel"
                aria-labelledby="role-permissions-tab"
                hidden={roleTab !== 'permissions'}
              >
                <RolePermissionsEditor
                  embedded
                  role={selected}
                  capabilities={managed?.capabilities}
                  unavailable={
                    isLoading || Boolean(error) || order.dirty || order.saving || administrationBusy
                  }
                  onSave={(permissions) => updatePermissions(selected.id, permissions)}
                  onSuccess={() => toast.show('Permisos guardados')}
                  onInteraction={toast.clear}
                  onStatusChange={statusChanged}
                  onBack={() => {
                    if (canChangeEditor()) {
                      setSelectedId(null);
                      setEditorStatus({ dirty: false, busy: false });
                    }
                  }}
                />
              </div>
              {canReadMembers && (
                <RoleMembersTab
                  active={roleTab === 'members'}
                  serverId={serverId}
                  roleId={selected.id}
                  name={selected.name}
                />
              )}
            </RoleAdministrationActions>
          </div>
        ) : (
          <p className="role-editor-empty">Seleccioná un rol para ver sus permisos generales.</p>
        )}
      </div>
    </section>
  );
}
