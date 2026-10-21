import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { RoleManagementContext, ServerPermission, ServerRole } from '@discordia/core';
import { SERVER_PERMISSIONS } from '@discordia/core';
import { permissionLabels } from './permissionLabels';

const DRAG_THRESHOLD_PX = 6;

export function RoleHierarchyList({
  roles,
  context,
  ids,
  selectedId,
  disabled,
  canMove,
  onMove,
  onSelect,
}: {
  roles: ServerRole[];
  context: RoleManagementContext | null;
  ids: string[];
  selectedId: string | null;
  disabled: boolean;
  canMove: (from: string, to: string) => boolean;
  onMove: (from: string, to: string) => void;
  onSelect: (id: string) => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const gesture = useRef<{
    id: string;
    pointerId: number;
    x: number;
    y: number;
    dragging: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const destination = (event: ReactPointerEvent<HTMLLIElement>, from: string) => {
    const hit = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
    const row = hit instanceof Element ? hit.closest<HTMLElement>('.role-hierarchy-row') : null;
    const id = row?.dataset.roleId;
    return row && listRef.current?.contains(row) && id && canMove(from, id) ? id : null;
  };
  const endDrag = () => {
    gesture.current = null;
    setDragged(null);
    setTarget(null);
  };
  const byId = new Map(roles.map((role) => [role.id, role]));
  return (
    <nav aria-label="Roles del servidor">
      <ul className="server-role-list" ref={listRef}>
        {ids.map((id, index) => {
          const role = byId.get(id);
          if (!role) return null;
          const capabilities = context?.roles.find((item) => item.id === id)?.capabilities;
          const above = ids
            .slice(0, index)
            .reverse()
            .find((other) => canMove(id, other));
          const below = ids.slice(index + 1).find((other) => canMove(id, other));
          const movable = !!above || !!below;
          return (
            <li
              key={id}
              data-role-id={id}
              className={`role-hierarchy-row${movable && !disabled ? ' is-movable' : ''}${dragged === id ? ' is-dragging' : ''}${target === id ? ' is-drop-target' : ''}`}
              title={
                movable && !disabled
                  ? 'Arrastrá para reordenar; también podés usar Subir y Bajar'
                  : undefined
              }
              // Use pointer dragging rather than native HTML DnD so touch and mouse
              // share the same threshold, cancellation and click-suppression rules.
              onDragStart={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                if (event.button !== 0 || event.isPrimary === false) return;
                endDrag();
                suppressClick.current = false;
                if (
                  !movable ||
                  disabled ||
                  (event.target instanceof Element && event.target.closest('.role-order-controls'))
                )
                  return;
                gesture.current = {
                  id,
                  pointerId: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  dragging: false,
                };
              }}
              onPointerMove={(event) => {
                const current = gesture.current;
                if (!current || current.pointerId !== event.pointerId) return;
                if (!current.dragging) {
                  if (
                    Math.hypot(event.clientX - current.x, event.clientY - current.y) <
                    DRAG_THRESHOLD_PX
                  )
                    return;
                  current.dragging = true;
                  suppressClick.current = true;
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  setDragged(current.id);
                }
                event.preventDefault();
                setTarget(destination(event, current.id));
              }}
              onPointerUp={(event) => {
                const current = gesture.current;
                if (!current || current.pointerId !== event.pointerId) return;
                if (current.dragging) {
                  event.preventDefault();
                  const to = destination(event, current.id);
                  if (to) onMove(current.id, to);
                }
                if (event.currentTarget.hasPointerCapture?.(event.pointerId))
                  event.currentTarget.releasePointerCapture(event.pointerId);
                endDrag();
              }}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !gesture.current?.dragging) return;
                event.preventDefault();
                event.stopPropagation();
                const pointerId = gesture.current.pointerId;
                if (event.currentTarget.hasPointerCapture?.(pointerId))
                  event.currentTarget.releasePointerCapture(pointerId);
                endDrag();
              }}
              onClickCapture={(event) => {
                if (suppressClick.current && event.detail !== 0) {
                  event.preventDefault();
                  event.stopPropagation();
                  suppressClick.current = false;
                }
              }}
              onClick={(event) => {
                if (!disabled && event.target instanceof Element && !event.target.closest('button'))
                  onSelect(id);
              }}
            >
              <button
                type="button"
                className="role-select-button"
                aria-pressed={id === selectedId}
                disabled={disabled}
                onClick={() => onSelect(id)}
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
                {capabilities && !capabilities.canEditPermissions && <small>Solo lectura</small>}
                {capabilities && !capabilities.canReorder && <small>Posición protegida</small>}
              </button>
              {capabilities?.canReorder && (
                <div className="role-order-controls">
                  <button
                    type="button"
                    disabled={!above || disabled}
                    aria-label={`Subir ${role.name}`}
                    onClick={() => above && onMove(id, above)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={!below || disabled}
                    aria-label={`Bajar ${role.name}`}
                    onClick={() => below && onMove(id, below)}
                  >
                    ↓
                  </button>
                </div>
              )}
              {target === id && <span className="role-drop-label">Mover a esta posición</span>}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
