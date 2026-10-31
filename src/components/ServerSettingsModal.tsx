import { useEffect, useRef, useState } from 'react';

import { clearServerPermissionsCache, getUserErrorMessage, serversApi } from '@discordia/core';
import type { DefaultPermissions, Server, ServerSummary } from '@discordia/core';
import { ServerProfileSettings } from './ServerProfileSettings';
import { ServerRolesSettings } from './roles/ServerRolesSettings';
import { ServerActivityMetricsPanel } from './ServerActivityMetricsPanel';
import { useLightDismiss } from '../hooks/useLightDismiss';

interface ServerSettingsModalProps {
  server: ServerSummary;
  isOwner: boolean;
  onClose: () => void;
  onDelete?: () => void;
  onLeave?: () => void;
  onOpenBans?: () => void;
  onOpenOwnershipTransfers: () => void;
  /** Nombre, ícono o banner guardados: para actualizar la lista de servidores en el acto. */
  onServerSaved?: (server: Server) => void;
  initialSection?: 'general' | 'roles';
}

/**
 * Ajustes del servidor. Con canManage (owner o ADMINISTRATOR) arranca con
 * "Información del servidor": nombre, ícono y banner (SCRUM-53).
 *
 * Incluye los toggles de menciones a roles (CA2) y a todo
 * el servidor (CA3): lee `Server.defaultPermissions` y, si el usuario es owner o
 * ADMINISTRATOR (`canManage`), permite conceder o revocar `MENTION_ROLES` y
 * `MENTION_EVERYONE`.
 *
 * Ambos permisos también pueden venir de un rol: el toggle solo controla el
 * permiso base de todos los miembros. `MENTION_EVERYONE` arranca apagado.
 */
export function ServerSettingsModal({
  server,
  isOwner,
  onClose,
  onDelete,
  onLeave,
  onOpenBans,
  onOpenOwnershipTransfers,
  onServerSaved,
  initialSection = 'general',
}: ServerSettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Capture the opener before React applies autoFocus inside the new dialog.
  const previousFocusRef = useRef(document.activeElement);
  const [permissions, setPermissions] = useState<DefaultPermissions | null>(null);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [section, setSection] = useState<'general' | 'roles' | 'metrics'>(initialSection);
  const rolesLeaveGuard = useRef<() => boolean>(() => true);
  const requestClose = () => {
    if (isSavingPermissions || isSavingProfile) return;
    if (section !== 'roles' || rolesLeaveGuard.current()) onClose();
  };
  const lightDismiss = useLightDismiss<HTMLDialogElement>(requestClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = previousFocusRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    serversApi
      .getDefaultPermissions(server.id)
      .then((result) => {
        if (!cancelled) setPermissions(result);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPermissionsError(
            getUserErrorMessage(error, 'No pudimos cargar los permisos del servidor.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [server.id]);

  const mentionRolesAllowed = permissions?.permissions.includes('MENTION_ROLES') ?? false;
  const mentionEveryoneAllowed = permissions?.permissions.includes('MENTION_EVERYONE') ?? false;

  const setDefaultPermission = async (permission: string, allowed: boolean) => {
    if (!permissions || isSavingPermissions) return;
    const previous = permissions;
    const nextPermissions = allowed
      ? [...previous.permissions.filter((item) => item !== permission), permission]
      : previous.permissions.filter((item) => item !== permission);

    setPermissions({ ...previous, permissions: nextPermissions });
    setIsSavingPermissions(true);
    setPermissionsError(null);
    try {
      setPermissions(await serversApi.updateDefaultPermissions(server.id, nextPermissions));
      // El autocompletado de canales usa la caché de `useServerPermissions`;
      // invalidarla para que tome el cambio sin recargar la página.
      clearServerPermissionsCache();
    } catch (error) {
      setPermissions(previous);
      setPermissionsError(getUserErrorMessage(error, 'No pudimos guardar el cambio.'));
    } finally {
      setIsSavingPermissions(false);
    }
  };

  return (
    <dialog
      {...lightDismiss}
      ref={dialogRef}
      className={`modal server-settings-modal${section === 'roles' ? ' roles-settings-modal' : ''}`}
      aria-labelledby="server-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <h2 id="server-settings-title">Ajustes del servidor</h2>
      <p>{server.name}</p>
      <nav className="server-settings-tabs" aria-label="Configuración del servidor">
        <button
          className="secondary-button"
          type="button"
          aria-pressed={section === 'general'}
          onClick={() => {
            if (section !== 'roles' || rolesLeaveGuard.current()) setSection('general');
          }}
        >
          General
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-pressed={section === 'roles'}
          onClick={() => setSection('roles')}
        >
          Roles
        </button>
        {permissions?.canManage && (
          <button
            aria-pressed={section === 'metrics'}
            className="secondary-button"
            onClick={() => {
              if (section !== 'roles' || rolesLeaveGuard.current()) setSection('metrics');
            }}
            type="button"
          >
            Actividad
          </button>
        )}
      </nav>
      {section === 'metrics' && permissions?.canManage && (
        <ServerActivityMetricsPanel serverId={server.id} />
      )}
      {section === 'roles' && (
        <ServerRolesSettings key={server.id} serverId={server.id} leaveGuard={rolesLeaveGuard} />
      )}
      <div hidden={section !== 'general'}>
        {permissions?.canManage && (
          <ServerProfileSettings
            onSaved={(saved) => onServerSaved?.(saved)}
            onSavingChange={setIsSavingProfile}
            server={server}
          />
        )}
        <section className="ownership-settings-zone" aria-labelledby="mention-roles-settings-title">
          <h3 id="mention-roles-settings-title">Menciones a roles</h3>
          <p>
            Permite que cualquier miembro mencione un rol con <code>@rol</code> y notifique a todos
            sus integrantes. Si lo desactivás, solo podrán hacerlo quienes tengan el permiso por
            alguno de sus roles.
          </p>
          {permissions ? (
            <label className="settings-toggle">
              <input
                checked={mentionRolesAllowed}
                disabled={!permissions.canManage || isSavingPermissions}
                onChange={(event) =>
                  void setDefaultPermission('MENTION_ROLES', event.target.checked)
                }
                type="checkbox"
              />
              <span>Permitir que los miembros mencionen roles</span>
            </label>
          ) : (
            !permissionsError && <p role="status">Cargando permisos…</p>
          )}
          {isSavingPermissions && <p role="status">Guardando…</p>}
          {permissionsError && (
            <p className="message-error" role="alert">
              {permissionsError}
            </p>
          )}
          {permissions && !permissions.canManage && (
            <p className="settings-hint">
              Solo el dueño o un administrador puede cambiar esta opción.
            </p>
          )}
        </section>
        <section
          className="ownership-settings-zone"
          aria-labelledby="mention-everyone-settings-title"
        >
          <h3 id="mention-everyone-settings-title">Menciones a todo el servidor</h3>
          <p>
            Permite que cualquier miembro mencione a todo el servidor con <code>@everyone</code> y
            notifique a todos los miembros. Está apagado por defecto: solo el dueño, los
            administradores y quienes lo tengan por un rol pueden usarlo hasta que lo actives.
          </p>
          {permissions && (
            <label className="settings-toggle">
              <input
                checked={mentionEveryoneAllowed}
                disabled={!permissions.canManage || isSavingPermissions}
                onChange={(event) =>
                  void setDefaultPermission('MENTION_EVERYONE', event.target.checked)
                }
                type="checkbox"
              />
              <span>Permitir que los miembros mencionen a todo el servidor</span>
            </label>
          )}
        </section>
        <section className="ownership-settings-zone" aria-labelledby="ownership-settings-title">
          <h3 id="ownership-settings-title">Transferencias de propiedad</h3>
          <p>Revisa las solicitudes pendientes enviadas o recibidas para este servidor.</p>
          <button className="secondary-button" onClick={onOpenOwnershipTransfers} type="button">
            Ver transferencias pendientes
          </button>
        </section>
        {onOpenBans && (
          <section className="ownership-settings-zone" aria-labelledby="server-bans-settings-title">
            <h3 id="server-bans-settings-title">Vetos</h3>
            <p>Revisa quiénes están vetados en este servidor y levanta vetos.</p>
            <button className="secondary-button" onClick={onOpenBans} type="button">
              Ver vetados
            </button>
          </section>
        )}
        {isOwner ? (
          <section className="channel-danger-zone" aria-labelledby="server-deletion-title">
            <h3 id="server-deletion-title">Eliminar servidor</h3>
            <p>
              Elimina este servidor y sus canales de forma permanente. Esta acción no se puede
              deshacer.
            </p>
            <button className="danger-button" onClick={onDelete} type="button">
              Eliminar servidor
            </button>
          </section>
        ) : (
          <section className="leave-server-zone" aria-labelledby="leave-server-section-title">
            <h3 id="leave-server-section-title">Abandonar servidor</h3>
            <p>
              Dejarás de tener acceso a sus canales, pero el servidor seguirá disponible para sus
              miembros.
            </p>
            <button className="leave-server-button" onClick={onLeave} type="button">
              Abandonar servidor
            </button>
          </section>
        )}
      </div>
      <div className="modal-actions">
        <button autoFocus className="secondary-button" onClick={requestClose} type="button">
          Cerrar
        </button>
      </div>
    </dialog>
  );
}
