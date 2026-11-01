import { useCallback, useEffect, useRef, useState } from 'react';

import { directMessagesApi, getUserErrorMessage, useAuth } from '@discordia/core';
import type { DirectConversation, DirectEvent } from '@discordia/core';

import { useSessionDirectMessagesRealtime } from '../../hooks/useSessionDirectMessagesRealtime';

/**
 * Conversaciones privadas del usuario: paginadas, reordenadas en vivo por el
 * socket de la sesión y reconciliadas por REST al reconectar.
 */
export function useDirectInbox() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const page = await directMessagesApi.list(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setConversations((current) => [
        ...current,
        ...page.items.filter(
          (item) => !current.some((known) => known.conversationId === item.conversationId),
        ),
      ]);
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (!controller.signal.aborted)
        setError(getUserErrorMessage(loadError, 'No se pudieron cargar tus conversaciones.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setConversations([]);
    void load();
    return () => controllerRef.current?.abort();
  }, [load, user?.id]);

  // Un evento trae la conversación arriba de todo (la más reciente primero).
  const eventReceived = useCallback((event: DirectEvent) => {
    setConversations((current) => [
      event.conversation,
      ...current.filter((item) => item.conversationId !== event.conversation.conversationId),
    ]);
  }, []);
  const realtime = useSessionDirectMessagesRealtime();
  const { subscribe } = realtime;
  useEffect(() => subscribe(eventReceived), [subscribe, eventReceived]);
  useEffect(() => {
    if (realtime.syncVersion) void load();
  }, [realtime.syncVersion, load]);

  // Estables: la conversación abierta reinicia su estado si cambian.
  const reload = useCallback(() => void load(), [load]);
  const loadMore = useCallback(() => {
    if (nextCursor) void load(nextCursor);
  }, [load, nextCursor]);

  return {
    conversations,
    hasMore: nextCursor !== null,
    loadMore,
    loading,
    error,
    reload,
    realtime,
  };
}
