import { useCallback, useEffect, useRef, useState } from 'react';

import { messagesApi } from '../api/messages';
import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import type { MessageSearchFilters, MessageSearchResult } from '../types/message';

interface SearchState {
  serverId: string;
  items: MessageSearchResult[];
  nextCursor: string | null;
  filters: MessageSearchFilters | null;
  loading: boolean;
  error: string | null;
}
const empty = (serverId: string): SearchState => ({
  serverId,
  items: [],
  nextCursor: null,
  filters: null,
  loading: false,
  error: null,
});

export function useMessageSearch(serverId: string) {
  const [state, setState] = useState<SearchState>(() => empty(serverId));
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const loading = useRef(false);
  useEffect(() => {
    generation.current += 1;
    active.current?.abort();
    loading.current = false;
    return () => {
      generation.current += 1;
      active.current?.abort();
    };
  }, [serverId]);

  const run = useCallback(
    async (filters: MessageSearchFilters, cursor?: string) => {
      if (cursor && loading.current) return;
      const version = ++generation.current;
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      loading.current = true;
      setState((current) => ({
        ...(cursor ? current : empty(serverId)),
        serverId,
        filters,
        loading: true,
        error: null,
      }));
      try {
        let next = cursor;
        const visited = new Set<string>();
        for (;;) {
          const page = await messagesApi.search(
            serverId,
            { ...filters, cursor: next },
            controller.signal,
          );
          if (controller.signal.aborted || generation.current !== version) return;
          // A bounded backend scan can yield an empty page with a continuation.
          // Keep searching before declaring "Sin resultados".
          if (page.items.length || !page.nextCursor) {
            setState((current) => ({
              ...current,
              items: cursor
                ? [
                    ...current.items,
                    ...page.items.filter(
                      (item) =>
                        !current.items.some((existing) => existing.messageId === item.messageId),
                    ),
                  ]
                : page.items,
              nextCursor: page.nextCursor,
              loading: false,
              error: null,
            }));
            break;
          }
          if (visited.has(page.nextCursor) || page.nextCursor === next) {
            throw new Error('La búsqueda no pudo continuar. Volvé a intentarlo.');
          }
          visited.add(page.nextCursor);
          next = page.nextCursor;
        }
      } catch (error) {
        if (!controller.signal.aborted && generation.current === version) {
          const lostAccess =
            error instanceof ApiError && (error.status === 403 || error.status === 404);
          setState((current) => ({
            ...current,
            ...(lostAccess ? { items: [], nextCursor: null } : {}),
            loading: false,
            error: getUserErrorMessage(error, 'No se pudieron buscar los mensajes.'),
          }));
        }
      } finally {
        if (generation.current === version) loading.current = false;
      }
    },
    [serverId],
  );

  const visible = state.serverId === serverId ? state : empty(serverId);
  return {
    ...visible,
    search: run,
    loadMore: () =>
      visible.filters && visible.nextCursor
        ? run(visible.filters, visible.nextCursor)
        : Promise.resolve(),
    retry: () =>
      visible.filters ? run(visible.filters, visible.nextCursor ?? undefined) : Promise.resolve(),
  };
}

export function useSearchMembers(serverId: string) {
  const [state, setState] = useState({ serverId, ids: [] as string[], loading: true, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const ids = new Set<string>();
      const visited = new Set<string>();
      let cursor: string | undefined;
      try {
        do {
          const page = await serversApi.listMembers(serverId, cursor, controller.signal);
          if (controller.signal.aborted) return;
          page.data.forEach((member) => ids.add(member.userId));
          setState({ serverId, ids: [...ids], loading: Boolean(page.nextCursor), error: '' });
          if (page.nextCursor && visited.has(page.nextCursor)) throw new Error('Cursor repetido');
          if (page.nextCursor) visited.add(page.nextCursor);
          cursor = page.nextCursor ?? undefined;
        } while (cursor);
      } catch {
        if (!controller.signal.aborted)
          setState({
            serverId,
            ids: [...ids],
            loading: false,
            error: 'No se pudo completar la lista de autores. Podés buscar por texto.',
          });
      }
    })();
    return () => controller.abort();
  }, [serverId]);
  return state.serverId === serverId ? state : { serverId, ids: [], loading: true, error: '' };
}
