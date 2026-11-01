import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import type { ServerMember, ServerSummary } from '@discordia/core';

import { DirectBlockControl } from '../../components/DirectBlockControl';
import { MemberRoleMenu } from '../../components/roles/MemberRoleMenu';
import { cx } from '../../ui/cx';
import { memberActions } from './memberActions';
import type { MemberActionHandlers } from './memberActions';

interface MemberContextMenuProps extends MemberActionHandlers {
  member: ServerMember;
  memberName?: string;
  server: ServerSummary;
  currentUserId?: string;
  x: number;
  y: number;
  /** Elemento que abrió el menú: recupera el foco al cerrar. */
  origin: HTMLElement | null;
  onClose: () => void;
}

/**
 * Acciones sobre un miembro (clic derecho o Shift+F10): perfil, MD, transferir,
 * bloquear, roles, reportar y banear. Flechas, Inicio y Fin recorren las
 * opciones; Esc cierra y devuelve el foco a la fila.
 */
export function MemberContextMenu({
  member,
  memberName,
  server,
  currentUserId,
  x,
  y,
  origin,
  onClose,
  ...handlers
}: MemberContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const actions = memberActions(member, server, currentUserId, handlers);

  useEffect(() => {
    const menu = menuRef.current;
    const focusFrame = window.requestAnimationFrame(() => {
      // Un submenú pudo haber tomado el foco antes de este primer frame.
      if (!menu?.contains(document.activeElement))
        // Primero la acción principal (perfil, MD…), no los submenús de bloqueo o roles.
        (
          menu?.querySelector<HTMLElement>('[data-primary-action]') ??
          menu?.querySelector<HTMLElement>('[role="menuitem"]') ??
          menu
        )?.focus();
    });
    const closeOnPointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const closeOnKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        origin?.focus();
        onClose();
      } else if (event.key === 'Tab') onClose();
    };
    document.addEventListener('mousedown', closeOnPointer);
    document.addEventListener('keydown', closeOnKey);
    window.addEventListener('resize', onClose);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', closeOnPointer);
      document.removeEventListener('keydown', closeOnKey);
      window.removeEventListener('resize', onClose);
      if (menu?.contains(document.activeElement)) origin?.focus();
    };
  }, [onClose, origin]);

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ).filter((item) => !item.disabled && item.closest('[role="menu"]') === event.currentTarget);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  const item = (label: string, action: () => void, danger = false): ReactNode => (
    <button
      className={cx(
        'w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none',
        danger ? 'text-danger-400' : 'text-fg-secondary',
      )}
      data-primary-action=""
      onClick={() => {
        onClose();
        action();
      }}
      role="menuitem"
      type="button"
    >
      {label}
    </button>
  );

  return (
    <div
      aria-label={`Acciones para ${memberName ?? member.userId}`}
      className="fixed z-50 w-[196px] animate-card-in overflow-y-auto rounded-xl border border-white/10 bg-surface-raised p-1 shadow-2xl"
      onKeyDown={navigate}
      ref={menuRef}
      role="menu"
      style={{ left: x, top: y, maxHeight: `calc(100dvh - ${y + 8}px)` }}
      tabIndex={-1}
    >
      {actions.canViewProfile && item('Ver perfil', () => handlers.onOpenProfile?.(member))}
      {actions.canMessage && item('Mandar MD', () => handlers.onOpenDirectMessage?.(member))}
      {actions.canTransfer &&
        item('Transferir propiedad', () => handlers.onTransferOwnership?.(member))}
      {/* TODO(estilos): bloqueo y roles todavía usan global.css dentro del menú. */}
      <div className="legacy contents">
        {actions.canMessage && (
          <DirectBlockControl
            actorId={currentUserId}
            inMenu
            userId={member.userId}
            userName={memberName}
          />
        )}
        {currentUserId && (
          <MemberRoleMenu
            actorId={currentUserId}
            key={`${server.id}:${member.membershipId}:${currentUserId}`}
            membershipId={member.membershipId}
            serverId={server.id}
          />
        )}
      </div>
      {actions.canReport && item('Reportar miembro', () => handlers.onReportMember?.(member), true)}
      {actions.canBan && item('Banear miembro', () => handlers.onBanMember?.(member), true)}
    </div>
  );
}
