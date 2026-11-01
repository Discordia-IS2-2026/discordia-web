import { useCallback, useEffect, useRef, useState } from 'react';

import type { Page } from '../../services/types';

/**
 * Listado paginado por cursor que se carga solo y se reinicia cuando cambia
 * `scope` (otro servidor, otro filtro). Cada recarga invalida las respuestas
 * anteriores (una respuesta vieja no pisa a la nueva), los ítems repetidos entre
 * páginas no se duplican y las recargas posteriores no vacían la lista mientras
 * llegan los datos nuevos.
 */
export function usePagedList<T>(
  scope: string,
  load: (cursor: string | undefined, signal?: AbortSignal) => Promise<Page<T>>,
  keyOf: (item: T) => string,
  errorMessage: (error: unknown) => string,
) {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const latest = useRef({ load, keyOf, errorMessage });
  latest.current = { load, keyOf, errorMessage };

  const reload = useCallback(async (signal?: AbortSignal) => {
    const current = ++generation.current;
    setError(null);
    try {
      const page = await latest.current.load(undefined, signal);
      if (current !== generation.current) return;
      setItems(page.data);
      setNextCursor(page.nextCursor);
    } catch (caught) {
      if (current !== generation.current || signal?.aborted) return;
      setError(latest.current.errorMessage(caught));
    } finally {
      if (current === generation.current) setIsLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!nextCursor || isLoadingMore) return;
    const current = generation.current;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await latest.current.load(nextCursor);
      if (current !== generation.current) return;
      setItems((existing) => {
        const keys = new Set(existing.map(latest.current.keyOf));
        return [...existing, ...page.data.filter((item) => !keys.has(latest.current.keyOf(item)))];
      });
      setNextCursor(page.nextCursor);
    } catch (caught) {
      if (current === generation.current) setError(latest.current.errorMessage(caught));
    } finally {
      setIsLoadingMore(false);
    }
  }, [nextCursor, isLoadingMore]);

  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    setNextCursor(null);
    setIsLoading(true);
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload, scope]);

  const remove = useCallback(
    (key: string) =>
      setItems((existing) => existing.filter((item) => latest.current.keyOf(item) !== key)),
    [],
  );

  return {
    items,
    setItems,
    hasMore: nextCursor !== null,
    isLoading,
    isLoadingMore,
    error,
    reload,
    loadMore,
    remove,
  };
}
