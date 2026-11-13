import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { RoleManagementContext, ServerPermission, ServerRole } from '@discordia/core';
import { SERVER_PERMISSIONS } from '@discordia/core';
import { permissionLabels } from './permissionLabels';
import { RoleDragOverlay } from './RoleDragOverlay';
import type { RoleDragGeometry } from './RoleDragOverlay';

const DRAG_THRESHOLD_PX = 6;

const permissionSummary = (role: ServerRole) =>
  role.permissions.length
    ? role.permissions
        .map((permission) =>
          SERVER_PERMISSIONS.some((known) => known === permission)
            ? permissionLabels[permission as ServerPermission].title
            : permission,
        )
        .join(' · ')
    : 'Sin permisos';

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
  const [overlay, setOverlay] = useState<RoleDragGeometry | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const position = useRef({ left: 0, top: 0 });
  const targetRef = useRef<string | null>(null);
  const stopWatching = useRef<(() => void) | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const gesture = useRef<{
    id: string;
    pointerId: number;
    x: number;
    y: number;
    dragging: boolean;
    owner: HTMLLIElement;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const destination = (event: ReactPointerEvent<HTMLLIElement>, from: string) => {
    const hit = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
    const row = hit instanceof Element ? hit.closest<HTMLElement>('.role-hierarchy-row') : null;
    const id = row?.dataset.roleId;
    return row && listRef.current?.contains(row) && id && canMove(from, id) ? id : null;
  };
  const releaseGesture = useCallback(() => {
    stopWatching.current?.();
    stopWatching.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const current = gesture.current;
    gesture.current = null;
    if (current?.owner.hasPointerCapture?.(current.pointerId))
      current.owner.releasePointerCapture(current.pointerId);
    targetRef.current = null;
  }, []);
  const endDrag = useCallback(() => {
    releaseGesture();
    setDragged(null);
    setTarget(null);
    setOverlay(null);
  }, [releaseGesture]);
  const paintOverlay = useCallback(() => {
    if (overlayRef.current)
      overlayRef.current.style.transform = `translate3d(${position.current.left}px, ${position.current.top}px, 0)`;
  }, []);
  useLayoutEffect(() => {
    if (overlay) paintOverlay();
  }, [overlay, paintOverlay]);
  useLayoutEffect(() => {
    endDrag();
    return releaseGesture;
  }, [context?.serverId, endDrag, releaseGesture]);
  useLayoutEffect(() => {
    if (gesture.current && (disabled || !ids.includes(gesture.current.id))) endDrag();
  }, [disabled, ids, endDrag]);
  const watchGesture = () => {
    const cancelPointer = (event: PointerEvent) => {
      if (gesture.current?.pointerId === event.pointerId) endDrag();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && gesture.current?.dragging) {
        event.preventDefault();
        event.stopPropagation();
        endDrag();
      }
    };
    document.addEventListener('pointerup', cancelPointer);
    document.addEventListener('pointercancel', cancelPointer);
    document.addEventListener('keydown', escape, true);
    window.addEventListener('blur', endDrag);
    window.addEventListener('resize', endDrag);
    stopWatching.current = () => {
      document.removeEventListener('pointerup', cancelPointer);
      document.removeEventListener('pointercancel', cancelPointer);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener('blur', endDrag);
      window.removeEventListener('resize', endDrag);
    };
  };
  const byId = new Map(roles.map((role) => [role.id, role]));
  const draggedRole = dragged ? byId.get(dragged) : undefined;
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
              data-drop-edge={
                target === id && dragged
                  ? ids.indexOf(dragged) < index
                    ? 'after'
                    : 'before'
                  : undefined
              }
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
                const bounds = event.currentTarget.getBoundingClientRect();
                gesture.current = {
                  id,
                  pointerId: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  dragging: false,
                  owner: event.currentTarget,
                  offsetX: event.clientX - bounds.left,
                  offsetY: event.clientY - bounds.top,
                  width: bounds.width,
                  height: bounds.height,
                };
                watchGesture();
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
                  current.owner.setPointerCapture?.(event.pointerId);
                  setDragged(current.id);
                  const topLayer = typeof HTMLElement.prototype.showPopover === 'function';
                  setOverlay({
                    width: current.width,
                    height: current.height,
                    left: event.clientX - current.offsetX,
                    top: event.clientY - current.offsetY,
                    topLayer,
                    host: topLayer
                      ? document.body
                      : (current.owner.closest('dialog') ?? document.body),
                  });
                }
                event.preventDefault();
                position.current = {
                  left: event.clientX - current.offsetX,
                  top: event.clientY - current.offsetY,
                };
                if (frame.current === null)
                  frame.current = requestAnimationFrame(() => {
                    frame.current = null;
                    paintOverlay();
                  });
                const nextTarget = destination(event, current.id);
                if (targetRef.current !== nextTarget) {
                  targetRef.current = nextTarget;
                  setTarget(nextTarget);
                }
              }}
              onPointerUp={(event) => {
                const current = gesture.current;
                if (!current || current.pointerId !== event.pointerId) return;
                if (current.dragging) {
                  event.preventDefault();
                  const to = destination(event, current.id);
                  if (to) onMove(current.id, to);
                }
                endDrag();
              }}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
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
                <span className="role-row-title">
                  <strong>{role.name}</strong>
                  {context?.defaultRoleId === role.id && (
                    <span className="role-default-badge">Predeterminado</span>
                  )}
                </span>
                <span className="role-row-summary">{permissionSummary(role)}</span>
                {capabilities && (!capabilities.canEditPermissions || !capabilities.canReorder) && (
                  <span className="role-row-tags">
                    {!capabilities.canEditPermissions && <small>Solo lectura</small>}
                    {!capabilities.canReorder && <small>Posición protegida</small>}
                  </span>
                )}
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
              {target === id && <span className="role-drop-label">Soltar aquí</span>}
            </li>
          );
        })}
      </ul>
      {overlay && draggedRole && (
        <RoleDragOverlay
          geometry={overlay}
          overlayRef={overlayRef}
          name={draggedRole.name}
          summary={permissionSummary(draggedRole)}
        />
      )}
    </nav>
  );
}
