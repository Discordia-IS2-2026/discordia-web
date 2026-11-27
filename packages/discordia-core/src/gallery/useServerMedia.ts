import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import { messagesApi } from '../api/messages';
import { getUserErrorMessage } from '../api/userError';
import type { ServerMediaItem, ServerMediaKind } from '../types/message';

interface MediaState {
  /** De qué servidor y pestaña son los datos: al cambiar, no se muestran los viejos. */
  key: string;
  items: ServerMediaItem[];
  nextCursor: string | null;
  loading: boolean;
  error: string | null;
  /** Ya terminó la primera carga (para distinguir "vacío" de "cargando"). */
  loaded: boolean;
}

const empty = (key: string, loading = false): MediaState => ({
  key,
  items: [],
  nextCursor: null,
  loading,
  error: null,
  loaded: false,
});

/** Un ítem por archivo: messageId + url lo identifica. */
const itemKey = (item: ServerMediaItem) => `${item.messageId}:${item.attachment.url}`;

/**
 * Galería multimedia de un servidor, por pestaña. Carga la primera página al
 * montarse (y al cambiar de servidor o pestaña) y pagina con `loadMore`. Una
 * página vacía con cursor (el backend acota lo que lee por request) se sigue
 * pidiendo sola antes de mostrar "no hay nada".
 */
export function useServerMedia(serverId: string, kind: ServerMediaKind) {
  const key = `${serverId}:${kind}`;
  const [state, setState] = useState<MediaState>(() => empty(key, true));
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const loading = useRef(false);

  const run = useCallback(
    async (cursor?: string) => {
      if (cursor && loading.current) return;
      const version = ++generation.current;
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      loading.current = true;
      setState((current) => ({
        ...(cursor && current.key === key ? current : empty(key)),
        loading: true,
        error: null,
      }));
      try {
        let next = cursor;
        const visited = new Set<string>();
        for (;;) {
          const page = await messagesApi.listServerMedia(
            serverId,
            { kind, cursor: next },
            controller.signal,
          );
          if (controller.signal.aborted || generation.current !== version) return;
          if (page.items.length || !page.nextCursor) {
            setState((current) => {
              const previous = cursor ? current.items : [];
              const seen = new Set(previous.map(itemKey));
              return {
                ...current,
                items: [...previous, ...page.items.filter((item) => !seen.has(itemKey(item)))],
                nextCursor: page.nextCursor,
                loading: false,
                error: null,
                loaded: true,
              };
            });
            break;
          }
          if (visited.has(page.nextCursor) || page.nextCursor === next) {
            throw new Error('No se pudo seguir cargando. Volvé a intentarlo.');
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
            loaded: true,
            error: getUserErrorMessage(error, 'No se pudo cargar el contenido multimedia.'),
          }));
        }
      } finally {
        if (generation.current === version) loading.current = false;
      }
    },
    [serverId, kind, key],
  );

  useEffect(() => {
    void run();
    return () => {
      generation.current += 1;
      active.current?.abort();
      loading.current = false;
    };
  }, [run]);

  const visible = state.key === key ? state : empty(key, true);
  return {
    items: visible.items,
    nextCursor: visible.nextCursor,
    loading: visible.loading,
    loaded: visible.loaded,
    error: visible.error,
    loadMore: () => (visible.nextCursor ? run(visible.nextCursor) : Promise.resolve()),
    /** Reintenta lo último que falló: la página siguiente si ya había ítems, o la primera. */
    retry: () => run(visible.items.length ? (visible.nextCursor ?? undefined) : undefined),
    reload: () => run(),
  };
}
