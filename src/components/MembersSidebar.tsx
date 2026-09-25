import { useEffect, useRef, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { ServerMember, ServerSummary } from '../types/server';

interface MembersSidebarProps {
  server: ServerSummary;
  isOpen: boolean;
  onClose: () => void;
}

function mergeMembers(current: ServerMember[], incoming: ServerMember[]): ServerMember[] {
  const membershipIds = new Set(current.map((member) => member.membershipId));
  return [...current, ...incoming.filter((member) => !membershipIds.has(member.membershipId))];
}

export function MembersSidebar({ server, isOpen, onClose }: MembersSidebarProps) {
  const [members, setMembers] = useState<ServerMember[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadMoreController = useRef<AbortController | null>(null);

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
  }, [reloadKey, server.id]);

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
                return (
                  <li className="member-row" key={member.membershipId} title={member.userId}>
                    <span aria-hidden="true" className="member-avatar">
                      ◉
                    </span>
                    <span className="member-identity">
                      <span className="member-short-id">{member.userId.slice(0, 8)}</span>
                      <span className="visually-hidden">
                        Identificador completo: {member.userId}
                      </span>
                    </span>
                    {isOwner && <span className="member-owner-badge">Owner</span>}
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
    </>
  );
}
