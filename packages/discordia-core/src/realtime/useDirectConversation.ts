import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { directMessagesApi } from '../api/directMessages';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/useAuth';
import type { DirectMessage, DirectEvent } from '../types/direct';
import type { DirectMessagesRealtime } from './useDirectMessagesRealtime';
import type { Message } from '../types/message';
import { newUUID } from '../uuid';
import { conversationReducer, initialConversationState } from './conversationReducer';
import type { UseChannelConversationResult } from './useChannelConversation';

export type ConversationView = Pick<
  UseChannelConversationResult,
  | 'messages'
  | 'pending'
  | 'isLoading'
  | 'error'
  | 'isLoadingOlder'
  | 'olderError'
  | 'hasMore'
  | 'reactionDetails'
  | 'send'
  | 'retry'
  | 'edit'
  | 'remove'
  | 'toggleReaction'
  | 'loadOlder'
  | 'loadReactions'
  | 'reload'
> & {
  /** Solo los canales de servidor pueden tener envíos bloqueados por palabras prohibidas. */
  discard?: UseChannelConversationResult['discard'];
};

// The existing presentation reducer uses channelId as its stream identifier.
// This mapping is local only; all network calls below use private endpoints.
const displayMessage = ({ conversationId, ...message }: DirectMessage): Message => ({
  ...message,
  channelId: conversationId,
});
const isBlockedSend = (error: unknown) => {
  if (error instanceof ApiError && error.status === 403) {
    const detail = error.body?.error;
    if (
      detail &&
      typeof detail === 'object' &&
      'code' in detail &&
      detail.code === 'direct_message_blocked'
    ) {
      return true;
    }
  }
  return false;
};
const errorMessage = (error: unknown) => {
  if (isBlockedSend(error)) return 'No podés enviar mensajes directos a este usuario.';
  return error instanceof Error ? error.message : 'No se pudo completar la operación.';
};

export function useDirectConversation(
  recipientId: string,
  conversationId: string | undefined,
  onCreated: (conversationId: string) => void,
  realtime?: DirectMessagesRealtime,
  onSendBlocked?: (content: string) => void,
): ConversationView & { syncError: string | null } {
  const { user } = useAuth();
  const [state, dispatch] = useReducer(conversationReducer, initialConversationState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const activeRef = useRef<string | null>(null);
  const scope = conversationId ?? `draft:${recipientId}`;
  const [syncError, setSyncError] = useState<string | null>(null);
  const inFlightLoads = useRef(new Set<DirectEvent[]>());
  const applyEvent = useCallback((event: DirectEvent) => {
    if ('message' in event) {
      dispatch({ type: 'send/success', message: displayMessage(event.message) });
    } else {
      dispatch({
        type: 'reactions/loaded',
        messageId: event.messageId,
        reactions: event.reactions,
      });
    }
  }, []);
  const subscribe = realtime?.subscribe;
  useEffect(() => {
    if (!subscribe) return;
    return subscribe((event) => {
      if (
        conversationId
          ? event.conversation.conversationId !== conversationId
          : !event.conversation.participantIds.includes(recipientId)
      )
        return;
      for (const queue of inFlightLoads.current) queue.push(event);
      applyEvent(event);
      if (!conversationId && 'message' in event) onCreated(event.conversation.conversationId);
    });
  }, [subscribe, conversationId, recipientId, onCreated, applyEvent]);

  useEffect(() => {
    activeRef.current = scope;
    const controller = new AbortController();
    const events: DirectEvent[] = [];
    const loads = inFlightLoads.current;
    loads.add(events);
    dispatch({ type: 'load/start' });
    if (!conversationId) {
      dispatch({ type: 'load/success', items: [], nextCursor: null });
    } else {
      void directMessagesApi
        .getHistory(conversationId, {}, controller.signal)
        .then((page) => {
          if (controller.signal.aborted) return;
          dispatch({
            type: 'load/success',
            items: page.items.map(displayMessage),
            nextCursor: page.nextCursor,
          });
          events.forEach(applyEvent);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            dispatch({ type: 'load/error', error: errorMessage(error) });
        })
        .finally(() => loads.delete(events));
    }
    return () => {
      activeRef.current = null;
      controller.abort();
      loads.delete(events);
    };
  }, [conversationId, scope, applyEvent]);

  const reload = useCallback(async () => {
    if (!conversationId) return;
    const events: DirectEvent[] = [];
    inFlightLoads.current.add(events);
    try {
      // Merge the latest snapshot without discarding older loaded pages or failed sends.
      const oldest = stateRef.current.messages[0]?.createdAt;
      const items: DirectMessage[] = [];
      let cursor: string | null = null;
      let nextCursor: string | null;
      do {
        const page = await directMessagesApi.getHistory(conversationId, { limit: 100, cursor });
        if (activeRef.current !== scope) return;
        items.unshift(...page.items);
        nextCursor = page.nextCursor;
        if (nextCursor && nextCursor === cursor)
          throw new Error('No se pudo continuar el historial.');
        cursor = nextCursor;
      } while (cursor && oldest && items[0]?.createdAt > oldest);
      const details = await Promise.all(
        items.map(async (message) => ({
          messageId: message.messageId,
          reactions:
            message.reactionsCount > 0
              ? (await directMessagesApi.getReactions(conversationId, message.messageId)).reactions
              : [],
        })),
      );
      if (activeRef.current !== scope) return;
      dispatch({ type: 'load/success', items: items.map(displayMessage), nextCursor });
      for (const detail of details) dispatch({ type: 'reactions/loaded', ...detail });
      events.forEach(applyEvent);
      setSyncError(null);
    } catch (error) {
      if (activeRef.current === scope) {
        if (stateRef.current.status === 'error')
          dispatch({ type: 'load/error', error: errorMessage(error) });
        throw error;
      }
    } finally {
      inFlightLoads.current.delete(events);
    }
  }, [conversationId, scope, applyEvent]);
  const syncVersion = realtime?.syncVersion ?? 0;
  const isLoading = state.status === 'loading';
  useEffect(() => {
    if (!syncVersion || !conversationId || isLoading) return;
    let cancelled = false;
    void reload()
      .then(() => {
        if (!cancelled) setSyncError(null);
      })
      .catch(() => {
        if (!cancelled) setSyncError('No se pudo recuperar el historial al reconectar.');
      });
    return () => {
      cancelled = true;
    };
    // A failed initial history load can recover on a new connection too.
  }, [syncVersion, conversationId, isLoading, reload]);

  const submit = useCallback(
    async (clientMsgId: string, content: string) => {
      dispatch({ type: 'send/start', clientMsgId, content });
      try {
        const message = await directMessagesApi.send(recipientId, { clientMsgId, content });
        if (activeRef.current !== scope) return;
        dispatch({ type: 'send/success', message: displayMessage(message) });
        if (!conversationId) onCreated(message.conversationId);
      } catch (error) {
        if (activeRef.current === scope) {
          if (isBlockedSend(error) && onSendBlocked) {
            // The client presents a known delivery restriction as chat state.
            // Return the unsent text to its composer instead of an error row.
            dispatch({ type: 'send/cancel', clientMsgId });
            onSendBlocked(content);
            return;
          }
          dispatch({ type: 'send/error', clientMsgId, error: errorMessage(error) });
        }
      }
    },
    [recipientId, conversationId, onCreated, scope, onSendBlocked],
  );

  const send = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (trimmed && trimmed.length <= 2000) await submit(newUUID(), trimmed);
    },
    [submit],
  );
  const retry = useCallback(
    async (clientMsgId: string) => {
      const pending = stateRef.current.pending.find((item) => item.clientMsgId === clientMsgId);
      if (pending?.status === 'failed') await submit(pending.clientMsgId, pending.content);
    },
    [submit],
  );
  const edit = useCallback(
    async (messageId: string, content: string) => {
      if (!conversationId) return;
      const message = await directMessagesApi.edit(conversationId, messageId, content.trim());
      if (activeRef.current === scope)
        dispatch({ type: 'message/upsert', message: displayMessage(message) });
    },
    [conversationId, scope],
  );
  const remove = useCallback(
    async (messageId: string) => {
      if (!conversationId) return;
      await directMessagesApi.remove(conversationId, messageId);
      if (activeRef.current !== scope) return;
      const existing = stateRef.current.messages.find((message) => message.messageId === messageId);
      if (existing) dispatch({ type: 'message/deleted', ...existing });
    },
    [conversationId, scope],
  );
  const loadOlder = useCallback(async () => {
    const current = stateRef.current;
    if (!conversationId || current.isLoadingOlder || !current.nextCursor) return;
    dispatch({ type: 'older/start' });
    try {
      const page = await directMessagesApi.getHistory(conversationId, {
        cursor: current.nextCursor,
      });
      if (activeRef.current === scope)
        dispatch({
          type: 'older/success',
          items: page.items.map(displayMessage),
          nextCursor: page.nextCursor,
        });
    } catch (error) {
      if (activeRef.current === scope)
        dispatch({ type: 'older/error', error: errorMessage(error) });
    }
  }, [conversationId, scope]);
  const loadReactions = useCallback(
    async (messageId: string) => {
      if (!conversationId) return;
      const result = await directMessagesApi.getReactions(conversationId, messageId);
      if (activeRef.current === scope)
        dispatch({ type: 'reactions/loaded', messageId, reactions: result.reactions });
    },
    [conversationId, scope],
  );
  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!conversationId || !user) return;
      // Fetch the current detail first so an unseen own reaction is removed correctly.
      const { reactions } = await directMessagesApi.getReactions(conversationId, messageId);
      const mine = reactions
        .find((reaction) => reaction.emoji === emoji)
        ?.userIds.includes(user.id);
      if (mine) await directMessagesApi.removeReaction(conversationId, messageId, emoji);
      else await directMessagesApi.addReaction(conversationId, messageId, emoji);
      await loadReactions(messageId);
    },
    [conversationId, user, loadReactions],
  );

  return {
    messages: state.messages,
    pending: state.pending,
    isLoading: state.status === 'loading',
    error: state.error,
    syncError,
    isLoadingOlder: state.isLoadingOlder,
    olderError: state.olderError,
    hasMore: state.hasMore,
    reactionDetails: state.reactionDetails,
    send,
    retry,
    edit,
    remove,
    loadOlder,
    loadReactions,
    toggleReaction,
    reload,
  };
}
