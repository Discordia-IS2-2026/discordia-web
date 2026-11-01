import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { clearServerPermissionsCache, getUserErrorMessage, serversApi } from '@discordia/core';
import type { DefaultPermissions, Server, ServerSummary } from '@discordia/core';

import { ServerProfileSettings } from '../../components/ServerProfileSettings';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Spinner } from '../../ui/Spinner';
import { AdminSectionHeader } from './AdminSection';

interface GeneralTabProps {
  server: ServerSummary;
  isOwner: boolean;
  /** Nombre, ícono o banner guardados: para actualizar la lista de servidores en el acto. */
  onServerSaved: (server: Server) => void;
  /** Hay un guardado en curso: el panel no se cierra hasta que termine. */
  onBusyChange: (busy: boolean) => void;
  onDelete: () => void;
  onLeave: () => void;
}

/**
 * Información del servidor (nombre, ícono y banner, SCRUM-53), permisos base de
 * menciones (CA2 y CA3) y la zona de peligro: eliminar (owner) o abandonar.
 */
export function GeneralTab({
  server,
  isOwner,
  onServerSaved,
  onBusyChange,
  onDelete,
  onLeave,
}: GeneralTabProps) {
  const [permissions, setPermissions] = useState<DefaultPermissions | null>(null);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    onBusyChange(isSavingPermissions || isSavingProfile);
  }, [isSavingPermissions, isSavingProfile, onBusyChange]);

  useEffect(() => {
    let cancelled = false;
    serversApi
      .getDefaultPermissions(server.id)
      .then((result) => {
        if (!cancelled) setPermissions(result);
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setPermissionsError(
            getUserErrorMessage(error, 'No pudimos cargar los permisos del servidor.'),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [server.id]);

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

  const toggle = (permission: string, label: string) =>
    permissions && (
      <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm">
        <input
          checked={permissions.permissions.includes(permission)}
          className="h-4 w-4 accent-primary-500"
          disabled={!permissions.canManage || isSavingPermissions}
          onChange={(event) => void setDefaultPermission(permission, event.target.checked)}
          type="checkbox"
        />
        <span>{label}</span>
      </label>
    );

  return (
    <>
      <AdminSectionHeader
        description={`Información y permisos base de ${server.name}.`}
        title="General"
      />
      {permissions?.canManage && (
        // TODO(estilos): migrar el formulario de perfil a tokens; mientras, isla heredada.
        <SettingsCard className="legacy">
          <ServerProfileSettings
            onSaved={onServerSaved}
            onSavingChange={setIsSavingProfile}
            server={server}
          />
        </SettingsCard>
      )}

      <SettingsCard
        description={
          <>
            Permite que cualquier miembro mencione un rol con <code>@rol</code> y notifique a todos
            sus integrantes. Si lo desactivás, solo podrán hacerlo quienes tengan el permiso por
            alguno de sus roles.
          </>
        }
        title="Menciones a roles"
      >
        {toggle('MENTION_ROLES', 'Permitir que los miembros mencionen roles')}
        {!permissions && !permissionsError && (
          <p className="mt-3 flex items-center gap-2 text-xs text-fg-subtle" role="status">
            <Spinner /> Cargando permisos…
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        description={
          <>
            Permite que cualquier miembro mencione a todo el servidor con <code>@everyone</code>.
            Está apagado por defecto: solo el dueño, los administradores y quienes lo tengan por un
            rol pueden usarlo hasta que lo actives.
          </>
        }
        title="Menciones a todo el servidor"
      >
        {toggle('MENTION_EVERYONE', 'Permitir que los miembros mencionen a todo el servidor')}
        {isSavingPermissions && (
          <p className="mt-2 text-xs text-fg-subtle" role="status">
            Guardando…
          </p>
        )}
        {permissionsError && (
          <p className="mt-2 text-xs text-danger-300" role="alert">
            {permissionsError}
          </p>
        )}
        {permissions && !permissions.canManage && (
          <p className="mt-2 text-xs text-fg-faint">
            Solo el dueño o un administrador puede cambiar esta opción.
          </p>
        )}
      </SettingsCard>

      {isOwner ? (
        <SettingsCard
          danger
          description="Elimina este servidor y sus canales de forma permanente. No se puede deshacer."
          title="Eliminar servidor"
        >
          <Button className="mt-3" onClick={onDelete} variant="danger">
            Eliminar servidor
          </Button>
        </SettingsCard>
      ) : (
        <SettingsCard
          danger
          description="Dejás de tener acceso a sus canales, pero el servidor sigue disponible para sus miembros."
          title="Abandonar servidor"
        >
          <Button className="mt-3" onClick={onLeave} variant="danger-soft">
            Abandonar servidor
          </Button>
        </SettingsCard>
      )}
    </>
  );
}

interface SettingsCardProps {
  className?: string;
  title?: string;
  description?: ReactNode;
  danger?: boolean;
  children?: ReactNode;
}

function SettingsCard({ className, title, description, danger, children }: SettingsCardProps) {
  return (
    <section
      className={cx(
        'mb-4 rounded-2xl border p-4',
        danger ? 'border-danger-400/20 bg-danger-500/5' : 'border-white/5 bg-white/[0.025]',
        className,
      )}
    >
      {title && <h3 className="text-sm font-bold">{title}</h3>}
      {description && <p className="mt-1 text-xs leading-5 text-fg-subtle">{description}</p>}
      {children}
    </section>
  );
}
