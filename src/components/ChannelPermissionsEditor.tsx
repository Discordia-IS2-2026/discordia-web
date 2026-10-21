import { useState } from 'react';
import {
  changePermissionDecision,
  draftOverride,
  hasUnknownChannelPermissions,
  permissionDecision,
} from '@discordia/core';
import type { ServerPermission, useChannelPermissions } from '@discordia/core';
import { permissionLabels } from './roles/permissionLabels';

type Editor = ReturnType<typeof useChannelPermissions>;
const labels = [
  ['allow', 'Permitir'],
  ['inherit', 'Heredar'],
  ['deny', 'Denegar'],
] as const;

export function ChannelPermissionsEditor({
  editor,
  blocked,
  onSaved,
  onInteraction,
}: {
  editor: Editor;
  blocked: boolean;
  onSaved: () => void;
  onInteraction: () => void;
}) {
  const [selection, setSelectedId] = useState('');
  const { snapshot, drafts } = editor;
  const missing =
    snapshot?.data.filter(
      (role) => drafts[role.roleId] && !editor.roles.some((r) => r.roleId === role.roleId),
    ) ?? [];
  const roles = [...editor.roles, ...missing].sort(
    (a, b) => b.position - a.position || a.roleId.localeCompare(b.roleId),
  );
  const selectedId = roles.some((r) => r.roleId === selection)
    ? selection
    : (roles[0]?.roleId ?? '');
  const role = roles.find((r) => r.roleId === selectedId);
  const baseline = snapshot?.data.find((r) => r.roleId === selectedId) ?? role;
  const override = baseline ? draftOverride(baseline, drafts[selectedId]) : { allow: [], deny: [] };
  const unknown = !!snapshot && !!baseline && hasUnknownChannelPermissions(snapshot, baseline);
  const unavailable =
    blocked || !editor.enabled || editor.loading || editor.saving || editor.denied;

  return (
    <section className="channel-permissions-editor" aria-labelledby="channel-permissions-title">
      <div className="roles-settings-heading">
        <h3 id="channel-permissions-title">Permisos del canal</h3>
        <span className="channel-permissions-progress" role="status" aria-live="polite">
          {editor.saving ? 'Guardando…' : editor.loading && !snapshot ? 'Cargando…' : ''}
        </span>
      </div>
      <p className="settings-hint">
        Vista simple por rol. La vista avanzada todavía no está disponible.
      </p>
      {!editor.enabled && (
        <p className="settings-hint">
          Solo el dueño o un administrador puede editar permisos del canal.
        </p>
      )}
      {(editor.error || editor.validation) && (
        <div className="form-error" role="alert">
          <p>{editor.error ?? editor.validation}</p>
          <div className="channel-permissions-recovery">
            {!editor.conflict && !editor.dirty && (
              <button
                type="button"
                className="secondary-button"
                disabled={blocked || editor.loading || editor.saving}
                onClick={() => void editor.refresh()}
              >
                Reintentar carga
              </button>
            )}
            {editor.dirty || editor.conflict ? (
              <button
                type="button"
                className="secondary-button"
                disabled={blocked || editor.loading || editor.saving}
                onClick={() => {
                  if (
                    window.confirm(
                      '¿Descartar los cambios de permisos y cargar el estado del servidor?',
                    )
                  ) {
                    onInteraction();
                    void editor.refresh(true);
                  }
                }}
              >
                Descartar cambios y actualizar
              </button>
            ) : null}
          </div>
        </div>
      )}
      {snapshot && (
        <>
          {roles.length === 0 ? (
            <p>No hay roles en este servidor.</p>
          ) : (
            <>
              <label htmlFor="channel-permission-role">Rol del servidor</label>
              <select
                id="channel-permission-role"
                value={selectedId}
                disabled={editor.saving || blocked}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {roles.map((r) => (
                  <option key={r.roleId} value={r.roleId}>
                    {r.name}
                    {drafts[r.roleId] ? ' · Cambios pendientes' : ''}
                    {missing.includes(r) ? ' · Ya no disponible' : ''}
                  </option>
                ))}
              </select>
              {role && (
                <>
                  <p className="settings-hint">
                    {drafts[selectedId] && 'reset' in drafts[selectedId]
                      ? 'Restablecimiento pendiente: se eliminará el override al guardar.'
                      : baseline?.configured
                        ? 'Este rol tiene una configuración explícita.'
                        : 'Sin override: hereda los permisos base y la jerarquía.'}
                  </p>
                  {unknown && (
                    <p className="form-error" role="alert">
                      Este rol contiene permisos desconocidos o incompatibles. No se borrarán
                      automáticamente. Actualizá la aplicación antes de editarlo.
                    </p>
                  )}
                  {snapshot.availablePermissions.map((permission) => {
                    const label = permissionLabels[permission as ServerPermission];
                    const decision = permissionDecision(override, permission);
                    return (
                      <fieldset
                        className="channel-permission-row"
                        key={permission}
                        disabled={unavailable || unknown || !label || missing.includes(role)}
                      >
                        <legend>{label?.title ?? `Permiso no reconocido: ${permission}`}</legend>
                        <p id={`channel-permission-${permission}-description`}>
                          {label?.description ??
                            'Actualizá la aplicación para editar este permiso.'}
                        </p>
                        <div className="channel-permission-segments">
                          {labels.map(([value, text]) => (
                            <label key={value} data-selected={decision === value}>
                              <input
                                type="radio"
                                name={`channel-permission-${permission}`}
                                value={value}
                                checked={decision === value}
                                aria-describedby={`channel-permission-${permission}-description`}
                                onChange={() => {
                                  onInteraction();
                                  editor.setDraft(
                                    selectedId,
                                    changePermissionDecision(override, permission, value),
                                  );
                                }}
                              />
                              <span>{text}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    );
                  })}
                  <div
                    className="channel-permissions-role-actions"
                    role="group"
                    aria-label="Acciones del rol seleccionado"
                  >
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={
                        unavailable || unknown || (!baseline?.configured && !drafts[selectedId])
                      }
                      onClick={() => {
                        onInteraction();
                        editor.setDraft(selectedId, { reset: true });
                      }}
                    >
                      Restablecer permisos del rol
                    </button>
                    {drafts[selectedId] && (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={unavailable}
                        onClick={() => {
                          onInteraction();
                          editor.setDraft(selectedId, {
                            allow: baseline!.allow,
                            deny: baseline!.deny,
                          });
                        }}
                      >
                        Deshacer cambios de este rol
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
          {editor.dirty && (
            <div
              className="channel-permissions-actions"
              role="group"
              aria-label="Cambios de permisos del canal"
            >
              <div className="channel-permissions-actions-summary">
                <strong>Cambios sin guardar</strong>
                <span className="settings-hint">
                  Se guardarán los cambios de todos los roles modificados.
                </span>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={blocked || editor.saving || !editor.dirty}
                  onClick={() => {
                    onInteraction();
                    editor.cancel();
                  }}
                >
                  Cancelar cambios
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={unavailable || !editor.dirty || editor.conflict || !!editor.validation}
                  onClick={async () => {
                    onInteraction();
                    if (await editor.save()) onSaved();
                  }}
                >
                  Guardar cambios
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
