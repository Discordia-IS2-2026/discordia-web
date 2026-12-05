import { useEffect, useRef, useState } from 'react';

import { readStatesApi } from '../api/readStates';
import type {
  NotificationHistoryParams,
  NotificationHistoryResponse,
  OwnershipHistoryItem,
} from '../types/readState';
import { useOwnershipTransfers } from './OwnershipTransfersProvider';

/** Solo los avisos de transferencia del historial (discordia-notifications). */
const OWNERSHIP_ONLY = ['ownership'] as const;
/** El máximo por página del backend: los avisos de transferencia son pocos. */
const PAGE_LIMIT = 50;
/** Tope de páginas por carga, por si el contador y el historial no coinciden. */
const MAX_PAGES = 5;

export interface UnreadOwnershipNoticesOptions {
  /** Inyectable para tests. */
  api?: {
    history: (
      params: NotificationHistoryParams,
      signal?: AbortSignal,
    ) => Promise<NotificationHistoryResponse<OwnershipHistoryItem>>;
  };
}

export interface UnreadOwnershipNoticesState {
  /** Avisos sin leer (solicitudes y resultados), del más nuevo al más viejo. */
  notices: OwnershipHistoryItem[];
  /** Hay avisos sin leer y todavía no llegó la lista. */
  isLoading: boolean;
}

/**
 * Avisos de transferencia SIN LEER, para la pestaña "No leídos" de la campana. Salen
 * del historial (`types=ownership`, con su campo `read`: la misma definición de
 * "leído" que el contador) y siguen al `unreadCount` de OwnershipTransfersProvider:
 * - en 0 (ack, abrir las transferencias, "marcar todo como leído" u otro dispositivo)
 *   la lista se vacía en el acto, sin pedir nada;
 * - si cambia, o llega un `ownership_transfer.updated`, se vuelve a pedir.
 * El historial cubre 30 días: un aviso sin leer más viejo cuenta en el punto pero no
 * aparece acá. Un fallo deja la lista anterior (se loguea, nunca se muestra).
 */
export function useUnreadOwnershipNotices({
  api = readStatesApi,
}: UnreadOwnershipNoticesOptions = {}): UnreadOwnershipNoticesState {
  const { unreadCount, onUpdated } = useOwnershipTransfers();
  const [notices, setNotices] = useState<OwnershipHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(unreadCount > 0);
  // Cada `ownership_transfer.updated` pide la lista de nuevo aunque el contador no
  // cambie (p. ej. una solicitud resuelta y otra nueva a la vez).
  const [updates, setUpdates] = useState(0);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => onUpdated(() => setUpdates((current) => current + 1)), [onUpdated]);

  useEffect(() => {
    if (unreadCount === 0) {
      setNotices([]);
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    setIsLoading(true);
    void (async () => {
      const unread: OwnershipHistoryItem[] = [];
      let cursor: string | undefined;
      try {
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const result = await apiRef.current.history(
            { limit: PAGE_LIMIT, cursor, types: OWNERSHIP_ONLY },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          unread.push(...result.items.filter((item) => item.type === 'ownership' && !item.read));
          if (!result.nextCursor || unread.length >= unreadCount) break;
          cursor = result.nextCursor;
        }
        setNotices(unread);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn('[ownership-transfers] could not load the unread notices', error);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [unreadCount, updates]);

  return { notices, isLoading };
}
