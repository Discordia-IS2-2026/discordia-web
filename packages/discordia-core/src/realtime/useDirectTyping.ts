import { useCallback, useEffect } from 'react';

import { useTypingUsers } from './typing';
import type { DirectMessagesRealtime } from './useDirectMessagesRealtime';

export interface DirectTyping {
  /** El otro participante, si está escribiendo ahora (a lo sumo uno). */
  typingUserIds: string[];
  /** Llamar mientras el usuario escribe (el throttle lo maneja el socket). */
  notifyTyping: () => void;
  /** Llamar al enviar. */
  resetTyping: () => void;
}

/**
 * "Está escribiendo…" de una conversación privada, sobre el socket de `/direct`
 * compartido. Sin `conversationId` (borrador de un MD nuevo) no hay a quién avisar.
 */
export function useDirectTyping(
  realtime: DirectMessagesRealtime | undefined,
  conversationId: string | undefined,
): DirectTyping {
  const { userIds, started, stopped, clear } = useTypingUsers();
  const subscribeTyping = realtime?.subscribeTyping;
  const subscribe = realtime?.subscribe;
  const isConnected = realtime?.isConnected ?? false;

  useEffect(() => {
    clear();
    if (!conversationId || !subscribeTyping || !subscribe) return;
    const stopTyping = subscribeTyping((event) => {
      if (event.conversationId === conversationId) started(event.userId);
    });
    // Llegó su mensaje: deja de "escribir" sin esperar a que venza el aviso.
    const stopMessages = subscribe((event) => {
      if (event.type === 'dm.created' && event.conversation.conversationId === conversationId) {
        stopped(event.message.authorId);
      }
    });
    return () => {
      stopTyping();
      stopMessages();
    };
  }, [conversationId, subscribeTyping, subscribe, started, stopped, clear]);

  // Sin socket no llegan avisos nuevos: no dejar al otro "escribiendo".
  useEffect(() => {
    if (!isConnected) clear();
  }, [isConnected, clear]);

  const notify = realtime?.notifyTyping;
  const reset = realtime?.resetTyping;
  const notifyTyping = useCallback(() => {
    if (conversationId) notify?.(conversationId);
  }, [conversationId, notify]);
  const resetTyping = useCallback(() => {
    if (conversationId) reset?.(conversationId);
  }, [conversationId, reset]);

  return { typingUserIds: userIds, notifyTyping, resetTyping };
}
