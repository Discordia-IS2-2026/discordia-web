import { useCallback, useEffect, useRef, useState } from 'react';

import { readStatesApi } from '../api/readStates';
import { getUserErrorMessage } from '../api/userError';
import type { NotificationHistoryItem } from '../types/readState';

export interface NotificationHistoryState {
  items: NotificationHistoryItem[];
  /** Cargando la primera página (refresh). */
  isLoading: boolean;
  /** Cargando la página siguiente. */
  isLoadingMore: boolean;
  /** Error de la última carga; `retry` la repite. */
  error: string | null;
  /** Hay una página más (nextCursor). */
  hasMore: boolean;
  /** Ya se pidió al menos una vez: distingue "vacío" de "todavía no cargó". */
  hasLoaded: boolean;
  /** Vuelve a la primera página (descarta lo cargado). */
  refresh: () => void;
  /** Página siguiente; no hace nada si ya hay una en curso o no hay más. */
  loadMore: () => void;
  /** Repite lo que falló: la primera página o la siguiente. */
  retry: () => void;
}

type Api = Pick<typeof readStatesApi, 'history'>;

/** Agrega `incoming` sin repetir ids (un pedido duplicado no duplica ítems). */
const appendUnique = (
  current: NotificationHistoryItem[],
  incoming: NotificationHistoryItem[],
): NotificationHistoryItem[] => {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...incoming.filter((item) => !seen.has(item.id) && seen.add(item.id))];
};

/**
 * Historial del centro de notificaciones, paginado por cursor. No carga nada
 * solo: la pantalla llama a refresh() al abrirse.
 */
export function useNotificationHistory({
  limit,
  api = readStatesApi,
}: { limit?: number; api?: Api } = {}): NotificationHistoryState {
  const [items, setItems] = useState<NotificationHistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [failed, setFailed] = useState<'first' | 'more' | null>(null);
  // Cada refresh invalida las respuestas en curso; loadMore no se superpone.
  const generationRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const loadingMoreRef = useRef(false);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const refresh = useCallback(() => {
    generationRef.current += 1;
    const generation = generationRef.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    loadingMoreRef.current = false;
    setIsLoading(true);
    setIsLoadingMore(false);
    setError(null);
    setFailed(null);
    api
      .history({ limit }, controller.signal)
      .then((page) => {
        if (generation !== generationRef.current) return;
        setItems(appendUnique([], page.items));
        setCursor(page.nextCursor);
      })
      .catch((caughtError: unknown) => {
        if (generation !== generationRef.current) return;
        setError(getUserErrorMessage(caughtError, 'No se pudo cargar el historial.'));
        setFailed('first');
      })
      .finally(() => {
        if (generation !== generationRef.current) return;
        setIsLoading(false);
        setHasLoaded(true);
      });
  }, [api, limit]);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMoreRef.current || isLoading) return;
    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setError(null);
    setFailed(null);
    api
      .history({ limit, cursor }, controllerRef.current?.signal)
      .then((page) => {
        if (generation !== generationRef.current) return;
        setItems((current) => appendUnique(current, page.items));
        setCursor(page.nextCursor);
      })
      .catch((caughtError: unknown) => {
        if (generation !== generationRef.current) return;
        setError(getUserErrorMessage(caughtError, 'No se pudieron cargar más notificaciones.'));
        setFailed('more');
      })
      .finally(() => {
        if (generation !== generationRef.current) return;
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      });
  }, [api, cursor, isLoading, limit]);

  const retry = useCallback(() => {
    if (failed === 'more') loadMore();
    else refresh();
  }, [failed, loadMore, refresh]);

  return {
    items,
    isLoading,
    isLoadingMore,
    error,
    hasMore: cursor !== null,
    hasLoaded,
    refresh,
    loadMore,
    retry,
  };
}
