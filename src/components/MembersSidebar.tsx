import { useEffect, useMemo, useRef, useState } from 'react';

import { getUserErrorMessage, serversApi, useUserProfiles } from '@discordia/core';
import type { ServerMember, ServerSummary } from '@discordia/core';

interface MembersSidebarProps {
  server: ServerSummary;
  currentUserId?: string;
  isOpen: boolean;
  onClose: () => void;
  onTransferOwnership?: (member: ServerMember) => void;
  onBanMember?: (member: ServerMember) => void;
  refreshKey?: number;
}

function mergeMembers(current: ServerMember[], incoming: ServerMember[]): ServerMember[] {
  const membershipIds = new Set(current.map((member) => member.membershipId));
  return [...current, ...incoming.filter((member) => !membershipIds.has(member.membershipId))];
}

export function MembersSidebar({
  server,
  currentUserId,
  isOpen,
  onClose,
  onTransferOwnership,
  onBanMember,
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
    x: number;
    y: number;
  } | null>(null);
  const loadMoreController = useRef<AbortController | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const contextActionRef = useRef<HTMLButtonElement>(null);
  const memberIds = useMemo(() => members.map((member) => member.userId), [members]);
  const profiles = useUserProfiles(memberIds);

  useEffect(() => {
    const controller = new AbortController();
    loadMoreController.current?.abort();
    setMembers([]);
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
    if (!contextMenu) return;

    const focusFrame = window.requestAnimationFrame(() => contextActionRef.current?.focus());
    const closeOnPointer = (event: MouseEvent) => {
      if (!contextMenuRef.current?.contains(event.target as Node)) setContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    document.addEventListener('mousedown', closeOnPointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', closeOnPointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [contextMenu]);

  // Por ahora solo el owner modera; con roles esto pasa a depender de los permisos.
  const isCurrentUserOwner = currentUserId === server.ownerId;
  const canTransferTo = (member: ServerMember) =>
    isCurrentUserOwner && member.userId !== server.ownerId && !!onTransferOwnership;
  const canBan = (member: ServerMember) =>
    isCurrentUserOwner &&
    member.userId !== server.ownerId &&
    member.userId !== currentUserId &&
    !!onBanMember;

  const openMemberMenu = (member: ServerMember, x: number, y: number) => {
    setContextMenu({
      member,
      x: Math.max(8, Math.min(x, window.innerWidth - 196)),
      y: Math.max(8, Math.min(y, window.innerHeight - 96)),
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
                const isOwner = member.userId === server.ownerId;
                const profile = profiles[member.userId];
                const hasActions = canTransferTo(member) || canBan(member);
                return (
                  <li
                    aria-haspopup={hasActions ? 'menu' : undefined}
                    className={`member-row${hasActions ? ' member-row-actionable' : ''}`}
                    key={member.membershipId}
                    onContextMenu={
                      hasActions
                        ? (event) => {
                            event.preventDefault();
                            openMemberMenu(member, event.clientX, event.clientY);
                          }
                        : undefined
                    }
                    onKeyDown={
                      hasActions
                        ? (event) => {
                            if (
                              event.key !== 'ContextMenu' &&
                              !(event.shiftKey && event.key === 'F10')
                            )
                              return;
                            event.preventDefault();
                            const bounds = event.currentTarget.getBoundingClientRect();
                            openMemberMenu(member, bounds.left + 16, bounds.bottom);
                          }
                        : undefined
                    }
                    tabIndex={hasActions ? 0 : undefined}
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
      {contextMenu && (
        <div
          aria-label={`Acciones para ${profiles[contextMenu.member.userId]?.name ?? contextMenu.member.userId}`}
          className="member-context-menu"
          ref={contextMenuRef}
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {canTransferTo(contextMenu.member) && (
            <button
              onClick={() => {
                onTransferOwnership?.(contextMenu.member);
                setContextMenu(null);
              }}
              ref={contextActionRef}
              role="menuitem"
              type="button"
            >
              Transferir propiedad
            </button>
          )}
          {canBan(contextMenu.member) && (
            <button
              className="member-context-danger"
              onClick={() => {
                onBanMember?.(contextMenu.member);
                setContextMenu(null);
              }}
              ref={canTransferTo(contextMenu.member) ? undefined : contextActionRef}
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
