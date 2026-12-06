import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { memberTimeoutMenuLabel } from '@discordia/core';
import type { ServerMember, ServerSummary } from '@discordia/core';

import { DirectBlockControl } from '../../components/DirectBlockControl';
import { MemberRoleMenu } from '../../components/roles/MemberRoleMenu';
import { FriendActions } from '../friends/FriendActions';
import { cx } from '../../ui/cx';
import { memberActions } from './memberActions';
import type { MemberActionHandlers, MemberRoleContext } from './memberActions';

interface MemberContextMenuProps extends MemberActionHandlers {
  member: ServerMember;
  /** Roles más altos de quien mira y del miembro, para mostrar u ocultar el aislamiento. */
  roles?: MemberRoleContext;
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
  roles,
  ...handlers
}: MemberContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const actions = memberActions(member, server, currentUserId, handlers, roles);
  const [left, setLeft] = useState(x);

  // No dejar que el menú se salga por la derecha cuando se abre cerca del borde.
  useLayoutEffect(() => {
    const width = menuRef.current?.getBoundingClientRect().width ?? 0;
    setLeft(Math.max(8, Math.min(x, window.innerWidth - width - 8)));
  }, [x]);

  useEffect(() => {
    const menu = menuRef.current;
    const focusFrame = window.requestAnimationFrame(() => {
      // Un submenú pudo haber tomado el foco antes de este primer frame.
      if (
        !menu?.contains(document.activeElement) &&
        !document.activeElement?.closest('[data-member-submenu]')
      )
        // Primero la acción principal (perfil, MD…), no los submenús de bloqueo o roles.
        (
          menu?.querySelector<HTMLElement>('[data-primary-action]') ??
          menu?.querySelector<HTMLElement>('[role="menuitem"]') ??
          menu
        )?.focus();
    });
    const closeOnPointer = (event: MouseEvent) => {
      const target = event.target as Element;
      // El submenú de roles vive en un portal fuera de menuRef.
      if (!menuRef.current?.contains(target) && !target.closest?.('[data-member-submenu]'))
        onClose();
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
      if (
        menu?.contains(document.activeElement) ||
        document.activeElement?.closest('[data-member-submenu]')
      )
        origin?.focus();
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
      className={cx(danger && 'text-danger-400')}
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
      aria-label={`Acciones para ${memberName?.trim() || 'Usuario desconocido'}`}
      className="member-context-menu fixed z-50 animate-card-in overflow-y-auto"
      onKeyDown={navigate}
      ref={menuRef}
      role="menu"
      style={{ left, top: y, maxHeight: `calc(100dvh - ${y + 8}px)` }}
      tabIndex={-1}
    >
      {actions.canViewProfile && item('Ver perfil', () => handlers.onOpenProfile?.(member))}
      {actions.canMessage && item('Mandar MD', () => handlers.onOpenDirectMessage?.(member))}
      {actions.canMessage && (
        <FriendActions
          onSelect={onClose}
          userId={member.userId}
          userName={memberName ?? 'este usuario'}
          variant="menu"
        />
      )}
      {actions.canTransfer &&
        item('Transferir propiedad', () => handlers.onTransferOwnership?.(member))}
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
      {actions.canReport && item('Reportar miembro', () => handlers.onReportMember?.(member), true)}
      {actions.canTimeout &&
        item(
          memberTimeoutMenuLabel(actions.isTimedOut),
          () => handlers.onTimeoutMember?.(member),
          true,
        )}
      {actions.canLiftTimeout &&
        item('Quitar aislamiento', () => handlers.onLiftMemberTimeout?.(member))}
      {actions.canKick &&
        item('Expulsar del servidor', () => handlers.onKickMember?.(member), true)}
      {actions.canBan && item('Banear miembro', () => handlers.onBanMember?.(member), true)}
    </div>
  );
}
