import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';
import type { ServerMember } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';

function mergeMembers(current: ServerMember[], incoming: ServerMember[]): ServerMember[] {
  const ids = new Set(current.map((member) => member.membershipId));
  return [...current, ...incoming.filter((member) => !ids.has(member.membershipId))];
}

/** Miembros del servidor por páginas; `refreshKey` fuerza a recargar desde cero. */
export function useMemberList(serverId: string, refreshKey: number) {
  const { moderation } = useServices();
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
    // Sin sesión, los headers de auth tiran sincrónicamente: dentro del async el error
    // llega al catch en vez de escaparse del efecto como un error no manejado.
    void (async () => moderation.listMembers(serverId, undefined, controller.signal))()
      .then((page) => {
        if (controller.signal.aborted) return;
        setMembers(page.data);
        setNextCursor(page.nextCursor);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setError(getUserErrorMessage(caught, 'No se pudieron cargar los miembros.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => {
      controller.abort();
      loadMoreController.current?.abort();
    };
  }, [moderation, serverId, refreshKey, reloadKey]);

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    const controller = new AbortController();
    loadMoreController.current = controller;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await moderation.listMembers(serverId, nextCursor, controller.signal);
      if (controller.signal.aborted) return;
      setMembers((current) => mergeMembers(current, page.data));
      setNextCursor(page.nextCursor);
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(getUserErrorMessage(caught, 'No se pudieron cargar más miembros.'));
    } finally {
      if (!controller.signal.aborted) setIsLoadingMore(false);
    }
  };

  return {
    members,
    hasMore: nextCursor !== null,
    isLoading,
    isLoadingMore,
    error,
    loadMore,
    reload: () => setReloadKey((key) => key + 1),
  };
}
