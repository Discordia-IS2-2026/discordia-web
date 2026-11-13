import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMemberRoles } from '@discordia/core';
import type { MemberRoleUnavailableReason } from '@discordia/core';

const unavailableLabels: Record<MemberRoleUnavailableReason, string> = {
  MISSING_MANAGE_ROLES_PERMISSION: 'No tenés permiso para gestionar roles',
  TARGET_PROTECTED: 'No podés modificar los roles de este miembro',
  INSUFFICIENT_ROLE_HIERARCHY: 'El rol está fuera de tu jerarquía',
  ROLE_PERMISSIONS_OUT_OF_SCOPE: 'El rol contiene permisos que no podés administrar',
  ROLE_ALREADY_ASSIGNED: 'Ya tiene este rol',
  ROLE_NOT_ASSIGNED: 'No tiene este rol',
};

export function MemberRoleMenu({
  serverId,
  membershipId,
  actorId,
}: {
  serverId: string;
  membershipId: string;
  actorId: string;
}) {
  const { context, loading, error, busy, mutationError, notice, reload, mutate } = useMemberRoles(
    serverId,
    membershipId,
    actorId,
  );
  const [submenu, setSubmenu] = useState<'assign' | 'remove' | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const assignRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const closeSubmenu = () => {
    const trigger = (submenu === 'assign' ? assignRef : removeRef).current;
    if (trigger?.disabled) trigger.closest<HTMLElement>('[role="menu"]')?.focus();
    else trigger?.focus();
    setSubmenu(null);
  };

  useLayoutEffect(() => {
    if (!submenu) return;
    const trigger = (submenu === 'assign' ? assignRef : removeRef).current;
    const menu = submenuRef.current;
    if (!trigger || !menu) return;
    const bounds = trigger.getBoundingClientRect();
    const width = menu.getBoundingClientRect().width || Math.min(300, window.innerWidth - 16);
    const height = menu.getBoundingClientRect().height;
    const right = bounds.right + 8;
    const left =
      right + width <= window.innerWidth - 8
        ? right
        : bounds.left - width - 8 >= 8
          ? bounds.left - width - 8
          : Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8));
    setPosition({ left, top: Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8)) });
    menu.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [submenu, context, loading, error]);

  const feedback = (
    <>
      {loading && (
        <p className="member-role-feedback" role="status">
          Cargando roles…
        </p>
      )}
      {error && (
        <div className="member-role-feedback" role="alert">
          <p>{error}</p>
          <button
            type="button"
            role="menuitem"
            disabled={busy || loading}
            onClick={() => void reload()}
          >
            Reintentar roles
          </button>
        </div>
      )}
      {!loading && !error && context?.roles.length === 0 && (
        <p className="member-role-feedback">No hay roles en este servidor.</p>
      )}
      {!loading &&
        !error &&
        context &&
        context.roles.length > 0 &&
        !context.roles.some((role) => role.canAssign || role.canRemove) && (
          <p className="member-role-feedback">No podés cambiar los roles de este miembro.</p>
        )}
      {mutationError && (
        <p className="member-role-feedback" role="alert">
          {mutationError}
        </p>
      )}
      {notice && (
        <p className="member-role-feedback" role="status">
          {notice}
        </p>
      )}
      {busy && (
        <p className="member-role-feedback" role="status">
          Actualizando roles…
        </p>
      )}
    </>
  );

  return (
    <div className="member-role-actions" role="none">
      {(['assign', 'remove'] as const).map((action) => {
        const label = action === 'assign' ? 'Dar rol' : 'Quitar rol';
        const available =
          context?.roles.some((role) => (action === 'assign' ? role.canAssign : role.canRemove)) ??
          false;
        return (
          <button
            key={action}
            ref={action === 'assign' ? assignRef : removeRef}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={submenu === action}
            aria-controls={submenu === action ? `${id}-submenu` : undefined}
            disabled={busy || loading || !!error || !available}
            onClick={() => setSubmenu((current) => (current === action ? null : action))}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' && available && !busy && !loading && !error) {
                event.preventDefault();
                event.stopPropagation();
                setSubmenu(action);
              }
            }}
          >
            {label}
            <span aria-hidden="true"> ›</span>
          </button>
        );
      })}
      {!submenu && feedback}
      {/* Portal: el menú padre tiene transform (animación) y overflow, que
          recortarían y desplazarían a este submenú con position: fixed. */}
      {submenu &&
        createPortal(
          <div
            data-member-submenu=""
            id={`${id}-submenu`}
            ref={submenuRef}
            className="member-context-menu member-role-submenu"
            style={position}
            role="menu"
            aria-label={submenu === 'assign' ? 'Dar rol' : 'Quitar rol'}
            aria-busy={busy || loading}
            onKeyDown={(event) => {
              if (event.key === 'Escape' || event.key === 'ArrowLeft') {
                event.preventDefault();
                event.stopPropagation();
                closeSubmenu();
              }
              if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                event.stopPropagation();
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLButtonElement>(
                    '[role="menuitem"]:not(:disabled)',
                  ),
                );
                const current = items.indexOf(document.activeElement as HTMLButtonElement);
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? items.length - 1
                      : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) %
                        items.length;
                items[next]?.focus();
              }
            }}
          >
            <button type="button" role="menuitem" onClick={closeSubmenu}>
              ← Volver
            </button>
            <div className="member-role-submenu-heading">
              {submenu === 'assign' ? 'Dar rol' : 'Quitar rol'}
            </div>
            {feedback}
            {context?.roles.map((role) => {
              const enabled = submenu === 'assign' ? role.canAssign : role.canRemove;
              const reason =
                submenu === 'assign' ? role.assignUnavailableReason : role.removeUnavailableReason;
              const description = reason
                ? (unavailableLabels[reason] ?? 'Esta acción no está disponible')
                : null;
              return (
                <button
                  key={role.roleId}
                  type="button"
                  role="menuitem"
                  disabled={!enabled || busy || loading || !!error}
                  aria-describedby={description ? `${id}-${role.roleId}-reason` : undefined}
                  onClick={() => void mutate(submenu, role.roleId)}
                >
                  <span>{role.name}</span>
                  {description && <small id={`${id}-${role.roleId}-reason`}>{description}</small>}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
