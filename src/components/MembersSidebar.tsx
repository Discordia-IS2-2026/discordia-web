import { useEffect, useMemo, useRef, useState } from 'react';

import {
  formatCustomStatus,
  getUserErrorMessage,
  serversApi,
  useUserProfiles,
  useUserPresence,
} from '@discordia/core';
import type { ServerMember, ServerSummary, UserPresenceStatus } from '@discordia/core';
import { DirectBlockControl } from './DirectBlockControl';
import { MemberRoleMenu } from './roles/MemberRoleMenu';

const NO_MEMBER_IDS: string[] = [];

const PRESENCE_LABEL: Record<UserPresenceStatus, string> = {
  online: 'En línea',
  idle: 'Ausente',
  dnd: 'No molestar',
  offline: 'Desconectado',
};

interface MembersSidebarProps {
  server: ServerSummary;
  currentUserId?: string;
  isOpen: boolean;
  onClose: () => void;
  onTransferOwnership?: (member: ServerMember) => void;
  onOpenDirectMessage?: (member: ServerMember) => void;
  onOpenProfile?: (member: ServerMember) => void;
  onBanMember?: (member: ServerMember) => void;
  /** Cualquier miembro puede reportar a otro. */
  onReportMember?: (member: ServerMember) => void;
  refreshKey?: number;
}

function mergeMembers(current: ServerMember[], incoming: ServerMember[]): ServerMember[] {
  const membershipIds = new Set(current.map((member) => member.membershipId));
  return [...current, ...incoming.filter((member) => !membershipIds.has(member.membershipId))];
}

function memberActions(
  member: ServerMember,
  server: ServerSummary,
  currentUserId: string | undefined,
  hasDirectMessage: boolean,
  hasTransfer: boolean,
  hasBan: boolean,
  hasReport: boolean,
) {
  const actorId = currentUserId?.toLowerCase();
  const memberId = member.userId.toLowerCase();
  const ownerId = server.ownerId.toLowerCase();
  const isOther = Boolean(actorId && actorId !== memberId);
  // Con isOther y actor === owner, el miembro nunca es el owner ni uno mismo.
  const isOwnerActing = isOther && actorId === ownerId;
  return {
    canMessage: isOther && hasDirectMessage,
    canTransfer: isOwnerActing && hasTransfer,
    // onBanMember solo llega si el actor modera (owner o ADMINISTRATOR). Al owner
    // no lo veta nadie; la jerarquía entre roles la valida el backend.
    canBan: isOther && memberId !== ownerId && hasBan,
    canReport: isOther && hasReport,
  };
}

export function MembersSidebar({
  server,
  currentUserId,
  isOpen,
  onClose,
  onTransferOwnership,
  onOpenDirectMessage,
  onOpenProfile,
  onBanMember,
  onReportMember,
  refreshKey = 0,
}: MembersSidebarProps) {
  const [members, setMembers] = useState<ServerMember[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [contextMenu, setContextMenu] = useState<{
    member: ServerMember;
    serverId: string;
    actorId?: string;
    x: number;
    y: number;
  } | null>(null);
  const loadMoreController = useRef<AbortController | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const contextActionRef = useRef<HTMLButtonElement>(null);
  const menuOriginRef = useRef<HTMLElement | null>(null);
  const memberIds = useMemo(() => members.map((member) => member.userId), [members]);
  const profiles = useUserProfiles(memberIds);
  // Solo se mira la presencia con el panel abierto: cerrado, no hay suscripciones.
  const presenceIds = isOpen ? memberIds : NO_MEMBER_IDS;
  const { presence } = useUserPresence(presenceIds);
  const menuMember =
    isOpen && contextMenu?.serverId === server.id && contextMenu.actorId === currentUserId
      ? members.find((member) => member.membershipId === contextMenu.member.membershipId)
      : undefined;
  const actionsFor = (member: ServerMember) =>
    memberActions(
      member,
      server,
      currentUserId,
      !!onOpenDirectMessage,
      !!onTransferOwnership,
      !!onBanMember,
      !!onReportMember,
    );
  const menuActions = menuMember
    ? actionsFor(menuMember)
    : { canMessage: false, canTransfer: false, canBan: false, canReport: false };
  const activeMenu =
    menuActions.canMessage ||
    menuActions.canTransfer ||
    menuActions.canBan ||
    menuActions.canReport ||
    (menuMember && currentUserId)
      ? contextMenu
      : null;
  const menuCanViewProfile = Boolean(
    menuMember &&
      onOpenProfile &&
      currentUserId &&
      menuMember.userId.toLowerCase() !== currentUserId.toLowerCase(),
  );

  useEffect(() => {
    const controller = new AbortController();
    loadMoreController.current?.abort();
    setMembers([]);
    setContextMenu(null);
    setNextCursor(null);
    setError(null);
    setIsLoading(true);
    setIsLoadingMore(false);

    void serversApi
      .listMembers(server.id, undefined, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setMembers(page.data);
        setNextCursor(page.nextCursor);
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        setError(getUserErrorMessage(loadError, 'No se pudieron cargar los miembros.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => {
      controller.abort();
      loadMoreController.current?.abort();
    };
  }, [refreshKey, reloadKey, server.id]);

  useEffect(() => {
    if (!isOpen) setContextMenu(null);
  }, [isOpen]);

  useEffect(() => {
    if (!activeMenu) return;

    const origin = menuOriginRef.current;
    const menu = contextMenuRef.current;
    const focusFrame = window.requestAnimationFrame(() => {
      // A submenu may have taken focus before this initial frame runs.
      if (!menu?.contains(document.activeElement)) (contextActionRef.current ?? menu)?.focus();
    });
    const closeOnPointer = (event: MouseEvent) => {
      if (!contextMenuRef.current?.contains(event.target as Node)) setContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        origin?.focus();
        setContextMenu(null);
      } else if (event.key === 'Tab') setContextMenu(null);
    };
    const closeOnResize = () => setContextMenu(null);
    document.addEventListener('mousedown', closeOnPointer);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeOnResize);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', closeOnPointer);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeOnResize);
      if (menu?.contains(document.activeElement)) origin?.focus();
    };
  }, [activeMenu]);

  const openMemberMenu = (member: ServerMember, x: number, y: number, origin: HTMLElement) => {
    menuOriginRef.current = origin;
    const actions = actionsFor(member);
    const canViewProfile =
      Boolean(onOpenProfile) &&
      Boolean(currentUserId) &&
      member.userId.toLowerCase() !== currentUserId?.toLowerCase();
    // "Mandar MD" suma también el control de bloqueo: dos filas.
    const actionCount =
      Number(canViewProfile) +
      Number(actions.canMessage) * 2 +
      Number(actions.canTransfer) +
      Number(actions.canBan) +
      (currentUserId ? 3 : 0);
    if (!actionCount) {
      setContextMenu(null);
      return;
    }
    setContextMenu({
      member,
      serverId: server.id,
      actorId: currentUserId,
      x: Math.max(8, Math.min(x, window.innerWidth - 196)),
      y: Math.max(8, Math.min(y, window.innerHeight - (actionCount * 36 + 20))),
    });
  };

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore) return;

    const cursor = nextCursor;
    const controller = new AbortController();
    loadMoreController.current = controller;
    setIsLoadingMore(true);
    setError(null);

    try {
      const page = await serversApi.listMembers(server.id, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setMembers((current) => mergeMembers(current, page.data));
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (controller.signal.aborted) return;
      setError(getUserErrorMessage(loadError, 'No se pudieron cargar más miembros.'));
    } finally {
      if (!controller.signal.aborted) setIsLoadingMore(false);
    }
  };

  return (
    <>
      {isOpen && (
        <button
          aria-label="Ocultar miembros"
          className="members-sidebar-backdrop"
          onClick={onClose}
          type="button"
        />
      )}
      <aside
        aria-label={`Miembros de ${server.name}`}
        className="members-sidebar"
        hidden={!isOpen}
        id="server-members-sidebar"
      >
        <header className="members-sidebar-header">
          <div>
            <h2>Miembros</h2>
            <span aria-label={`${members.length} miembros cargados`}>{members.length}</span>
          </div>
          <button aria-label="Ocultar miembros" onClick={onClose} type="button">
            ×
          </button>
        </header>

        <div className="members-sidebar-scroll">
          {isLoading && (
            <div className="members-state" role="status">
              <span aria-hidden="true" className="spinner" />
              Cargando miembros...
            </div>
          )}

          {!isLoading && error && members.length === 0 && (
            <div className="members-state members-error" role="alert">
              <strong>Miembros no disponibles</strong>
              <span>{error}</span>
              <button onClick={() => setReloadKey((current) => current + 1)} type="button">
                Reintentar
              </button>
            </div>
          )}

          {!isLoading && !error && members.length === 0 && (
            <p className="members-state">Este servidor no tiene miembros para mostrar.</p>
          )}

          {members.length > 0 && (
            <ul className="members-list">
              {members.map((member) => {
                const isOwner = member.userId.toLowerCase() === server.ownerId.toLowerCase();
                const profile = profiles[member.userId];
                const { canMessage, canTransfer, canBan } = actionsFor(member);
                const hasActions = canMessage || canTransfer || canBan || !!currentUserId;
                const canViewProfile =
                  Boolean(onOpenProfile) &&
                  (!currentUserId ||
                    member.userId.toLowerCase() !== currentUserId.toLowerCase());
                const isInteractive = hasActions || canViewProfile;
                const status = presence[member.userId] ?? 'offline';
                return (
                  <li
                    aria-haspopup={hasActions ? 'menu' : undefined}
                    aria-expanded={
                      hasActions
                        ? activeMenu?.member.membershipId === member.membershipId
                        : undefined
                    }
                    className={`member-row${isInteractive ? ' member-row-actionable' : ''}`}
                    key={member.membershipId}
                    onClick={canViewProfile ? () => onOpenProfile?.(member) : undefined}
                    onContextMenu={(event) => {
                      if (hasActions) event.preventDefault();
                      openMemberMenu(member, event.clientX, event.clientY, event.currentTarget);
                    }}
                    onKeyDown={
                      isInteractive
                        ? (event) => {
                            if (
                              canViewProfile &&
                              (event.key === 'Enter' || event.key === ' ')
                            ) {
                              event.preventDefault();
                              onOpenProfile?.(member);
                              return;
                            }
                            if (!hasActions) return;
                            if (
                              event.key !== 'ContextMenu' &&
                              !(event.shiftKey && event.key === 'F10')
                            )
                              return;
                            event.preventDefault();
                            const bounds = event.currentTarget.getBoundingClientRect();
                            openMemberMenu(
                              member,
                              bounds.left + 16,
                              bounds.bottom,
                              event.currentTarget,
                            );
                          }
                        : undefined
                    }
                    tabIndex={isInteractive ? 0 : undefined}
                    title={member.userId}
                  >
                    <span aria-hidden="true" className="member-avatar">
                      {profile?.avatar_url ? (
                        <img alt="" src={profile.avatar_url} />
                      ) : profile ? (
                        profile.name.slice(0, 1).toUpperCase()
                      ) : (
                        '◉'
                      )}
                      <span className="member-presence" data-status={status} />
                    </span>
                    <span className="member-identity">
                      {profile ? (
                        <span className="member-name">{profile.name}</span>
                      ) : (
                        <span className="member-short-id">{member.userId.slice(0, 8)}</span>
                      )}
                      <span className="visually-hidden">
                        Identificador completo: {member.userId}
                      </span>
                      {formatCustomStatus(profile) ? (
                        <span
                          className="member-status-text"
                          title={formatCustomStatus(profile)}
                        >
                          {formatCustomStatus(profile)}
                        </span>
                      ) : null}
                      <span className="visually-hidden">{PRESENCE_LABEL[status]}</span>
                    </span>
                    {isOwner && <span className="member-owner-badge">Propietario</span>}
                  </li>
                );
              })}
            </ul>
          )}

          {error && members.length > 0 && (
            <p className="members-page-error" role="alert">
              {error}
            </p>
          )}

          {nextCursor && (
            <button
              className="members-load-more"
              disabled={isLoadingMore}
              onClick={() => void loadMore()}
              type="button"
            >
              {isLoadingMore ? 'Cargando...' : 'Cargar más'}
            </button>
          )}
        </div>
      </aside>
      {activeMenu && menuMember && (
        <div
          aria-label={`Acciones para ${profiles[menuMember.userId]?.name ?? menuMember.userId}`}
          className="member-context-menu"
          ref={contextMenuRef}
          role="menu"
          tabIndex={-1}
          style={{
            left: activeMenu.x,
            top: activeMenu.y,
            maxHeight: `calc(100dvh - ${activeMenu.y + 8}px)`,
          }}
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
            ).filter(
              (button) =>
                !button.disabled && button.closest('[role="menu"]') === event.currentTarget,
            );
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? buttons.length - 1
                  : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                    buttons.length;
            buttons[next]?.focus();
          }}
        >
          {menuCanViewProfile && menuMember && (
            <button
              onClick={() => {
                setContextMenu(null);
                onOpenProfile?.(menuMember);
              }}
              ref={contextActionRef}
              role="menuitem"
              type="button"
            >
              Ver perfil
            </button>
          )}
          {menuActions.canMessage && (
            <button
              onClick={() => {
                setContextMenu(null);
                onOpenDirectMessage?.(menuMember);
              }}
              ref={menuCanViewProfile ? undefined : contextActionRef}
              role="menuitem"
              type="button"
            >
              Mandar MD
            </button>
          )}
          {menuActions.canTransfer && (
            <button
              onClick={() => {
                setContextMenu(null);
                onTransferOwnership?.(menuMember);
              }}
              ref={
                menuCanViewProfile || menuActions.canMessage
                  ? undefined
                  : contextActionRef
              }
              role="menuitem"
              type="button"
            >
              Transferir propiedad
            </button>
          )}
          {menuActions.canMessage && (
            <DirectBlockControl
              userId={menuMember.userId}
              actorId={currentUserId}
              userName={profiles[menuMember.userId]?.name}
              inMenu
            />
          )}
          {currentUserId && (
            <MemberRoleMenu
              key={`${server.id}:${menuMember.membershipId}:${currentUserId}`}
              serverId={server.id}
              membershipId={menuMember.membershipId}
              actorId={currentUserId}
            />
          )}
          {menuActions.canReport && (
            <button
              className="member-context-danger"
              onClick={() => {
                setContextMenu(null);
                onReportMember?.(menuMember);
              }}
              ref={
                menuCanViewProfile || menuActions.canMessage || menuActions.canTransfer
                  ? undefined
                  : contextActionRef
              }
              role="menuitem"
              type="button"
            >
              Reportar miembro
            </button>
          )}
          {menuActions.canBan && (
            <button
              className="member-context-danger"
              onClick={() => {
                setContextMenu(null);
                onBanMember?.(menuMember);
              }}
              ref={
                menuCanViewProfile ||
                menuActions.canMessage ||
                menuActions.canTransfer ||
                menuActions.canReport
                  ? undefined
                  : contextActionRef
              }
              role="menuitem"
              type="button"
            >
              Vetar miembro
            </button>
          )}
        </div>
      )}
    </>
  );
}
