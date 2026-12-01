import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import { messagesApi } from '../api/messages';
import { attachmentSendFailure, createAttachmentUploader } from '../attachments/attachments';
import { gifErrorFromApi } from '../gifs/gifs';
import type { AttachmentFile } from '../attachments/attachments';
import { ApiError } from '../api/client';
import { memberTimedOutUntil } from '../servers/memberTimeout';
import { useAuth } from '../auth/useAuth';
import { blockedWordsFromError, blockedWordsMessage } from '../moderation/blockedWords';
import { conversationReducer, initialConversationState } from './conversationReducer';
import { createInFlightEvents } from './inFlightEvents';
import { newUUID } from '../uuid';
import type { ConversationAction, PendingMessage, PendingReply } from './conversationReducer';
import type {
  CreatePollInput,
  Gif,
  Message,
  MessageEvent,
  MessageReply,
  PinEvent,
  PinnedMessage,
  PollEvent,
  ReactionEvent,
} from '../types/message';

const MAX_CONTENT_LENGTH = 2000;
const HISTORY_PAGE_SIZE = 50;
const MAX_CATCH_UP_PAGES = 10;
/** Resync al reconectar: páginas de 100 (el máximo de messaging), hasta 3 (300 mensajes). */
const RESYNC_PAGE_SIZE = 100;
const MAX_RESYNC_PAGES = 3;

const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Ocurrió un error inesperado.';

/** messaging rechazó la respuesta: el original se borró o ya no está en el canal. */
const isReplyTargetGone = (error: unknown): boolean => {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const nested = error.body?.error;
  return (
    typeof nested === 'object' &&
    nested !== null &&
    (nested as { code?: unknown }).code === 'invalid_reply_to'
  );
};

export const REPLY_TARGET_GONE_MESSAGE = 'El mensaje al que respondías ya no está disponible.';

/** Opciones de `send`: responder a un mensaje del canal. */
export interface SendOptions {
  replyTo?: MessageReply | null;
  /** Mencionar al autor del original (default true, como Discord). */
  mentionReplied?: boolean;
  /** Archivos a adjuntar: se suben al enviar (con ellos el texto puede ir vacío). */
  attachments?: AttachmentFile[];
  /** GIF de GIPHY, en lugar de archivos (con él el texto puede ir vacío). */
  gif?: Gif;
}

export interface ChannelConversationOptions {
  /** Load a bounded history window containing this search result. */
  initialMessageId?: string;
  /** Optional UI feedback; a history 403 denies viewing, a send 403 only denies publishing. */
  onReadForbidden?: () => void;
  onSendForbidden?: (content: string) => void;
  /**
   * 403 member_timed_out al enviar, editar o reaccionar: el usuario está aislado hasta
   * `until`. Se llama antes de onSendForbidden (que igual corre al enviar).
   */
  onMemberTimedOut?: (until: string) => void;
  canSend?: boolean;
  /** Monotonic client snapshot revision; only post-denial reads can release a 403 latch. */
  permissionsRevision?: number;
}

export interface UseChannelConversationResult {
  messages: Message[];
  pending: PendingMessage[];
  isLoading: boolean;
  error: string | null;
  isLoadingOlder: boolean;
  olderError: string | null;
  hasMore: boolean;
  /** messageId del mensaje confirmado más reciente; cursor de resume para reconexión. */
  lastMessageId: string | null;
  /** Desglose observado por mensaje/emoji (eventos + `loadReactions`). */
  reactionDetails: Record<string, Record<string, string[]>>;
  send: (content: string, options?: SendOptions) => Promise<void>;
  retry: (clientMsgId: string) => Promise<void>;
  /** Quita de la lista un envío fallido (p. ej. bloqueado por palabras prohibidas). */
  discard: (clientMsgId: string) => void;
  edit: (messageId: string, content: string) => Promise<void>;
  remove: (messageId: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => Promise<void>;
  /** Crea una encuesta en el canal. Tira el error (p. ej. palabras prohibidas) para el formulario. */
  createPoll: (input: CreatePollInput) => Promise<void>;
  /** Reemplaza el voto propio; [] lo quita. */
  votePoll: (messageId: string, answerIds: number[]) => Promise<void>;
  /** Solo el autor: termina la encuesta antes de tiempo. */
  endPoll: (messageId: string) => Promise<void>;
  /**
   * Fijados del canal (del más reciente al más viejo); null hasta llamar a
   * `loadPins`. Los eventos en vivo y los cambios propios los mantienen al día.
   */
  pins: PinnedMessage[] | null;
  /** Carga (o recarga) los fijados del canal. Tira el error para la UI. */
  loadPins: () => Promise<void>;
  /** Fija un mensaje (requiere PIN_MESSAGES). Tira el error para la UI. */
  pin: (messageId: string) => Promise<void>;
  /** Desfija un mensaje (requiere PIN_MESSAGES). Tira el error para la UI. */
  unpin: (messageId: string) => Promise<void>;
  loadOlder: () => Promise<void>;
  loadReactions: (messageId: string) => Promise<void>;
  /** Reintenta la carga inicial del canal activo (p. ej. tras un error de red). */
  reload: () => Promise<void>;
  /** Resume de reconexión: trae lo posterior a `lastMessageId` (US16 CA2). */
  catchUp: () => Promise<void>;
  /**
   * Después de una caída del socket: catchUp y, además, vuelve a pedir la ventana
   * cargada (hasta 300 mensajes, más `around` del mensaje inicial si hace falta)
   * para traer ediciones y borrados que pasaron sin socket (H-09).
   */
  resync: () => Promise<void>;
  /** Estado de tiempo real (Fase 3): alimenta eventos del WebSocket. */
  applyMessageEvent: (event: MessageEvent) => void;
  applyReactionEvent: (event: ReactionEvent) => void;
  applyPollEvent: (event: PollEvent) => void;
  applyPinEvent: (event: PinEvent) => void;
}

export function useChannelConversation(
  channelId: string | undefined,
  options: ChannelConversationOptions = {},
): UseChannelConversationResult {
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;
  const initialMessageId = options.initialMessageId;

  const [state, dispatch] = useReducer(conversationReducer, initialConversationState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const activeChannelRef = useRef<string | undefined>(channelId);
  activeChannelRef.current = channelId;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const deniedSendRef = useRef<{ channelId: string; revision: number | undefined } | null>(null);
  // Acciones de los eventos del socket que llegan durante un resync: se vuelven a
  // aplicar después de su respuesta (mismo mecanismo que los DMs).
  const inFlightRef = useRef(createInFlightEvents<ConversationAction>());
  // Cambia con cada canal (y al desmontar): un resync de otro canal se descarta.
  const resyncGenerationRef = useRef(0);
  const resyncAbortRef = useRef<AbortController | null>(null);
  const uploaderRef = useRef(createAttachmentUploader());

  const reportReadFailure = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 403) {
      dispatch({ type: 'reset' });
      optionsRef.current.onReadForbidden?.();
      return 'No tenés permiso para ver este canal.';
    }
    return toMessage(error);
  }, []);

  useEffect(() => {
    activeChannelRef.current = channelId;
    if (!channelId) {
      dispatch({ type: 'reset' });
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    dispatch({ type: 'load/start' });
    messagesApi
      .getHistory(
        channelId,
        initialMessageId
          ? { around: initialMessageId }
          : { limit: HISTORY_PAGE_SIZE, direction: 'before' },
        controller.signal,
      )
      .then((page) => {
        if (cancelled) return;
        dispatch({ type: 'load/success', items: page.items, nextCursor: page.nextCursor });
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        dispatch({ type: 'load/error', error: reportReadFailure(error) });
      });

    return () => {
      cancelled = true;
      controller.abort();
      // Un resync en curso es del canal que se deja: se cancela y se descarta.
      resyncGenerationRef.current += 1;
      resyncAbortRef.current?.abort();
      resyncAbortRef.current = null;
      if (activeChannelRef.current === channelId) activeChannelRef.current = undefined;
    };
  }, [channelId, initialMessageId, reportReadFailure]);

  const reload = useCallback(async () => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;

    dispatch({ type: 'load/start' });
    try {
      const page = await messagesApi.getHistory(
        targetChannel,
        optionsRef.current.initialMessageId
          ? { around: optionsRef.current.initialMessageId }
          : { limit: HISTORY_PAGE_SIZE, direction: 'before' },
      );
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'load/success', items: page.items, nextCursor: page.nextCursor });
    } catch (error) {
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'load/error', error: reportReadFailure(error) });
    }
  }, [reportReadFailure]);

  const submit = useCallback(
    async (
      clientMsgId: string,
      content: string,
      reply?: PendingReply,
      files: AttachmentFile[] = [],
      gif?: Gif,
    ) => {
      const targetChannel = activeChannelRef.current;
      if (
        !targetChannel ||
        optionsRef.current.canSend === false ||
        (optionsRef.current.canSend !== undefined && stateRef.current.status !== 'ready') ||
        (deniedSendRef.current?.channelId === targetChannel &&
          (optionsRef.current.permissionsRevision === undefined ||
            deniedSendRef.current.revision === undefined ||
            optionsRef.current.permissionsRevision <= deniedSendRef.current.revision))
      )
        return;

      dispatch({
        type: 'send/start',
        clientMsgId,
        content,
        replyTo: reply,
        attachments: files,
        gif,
      });
      try {
        // Primero se suben los archivos (una sola vez por clientMsgId: un reintento
        // reusa las URLs); después va el mensaje con las referencias.
        const attachments =
          files.length > 0 ? await uploaderRef.current.upload(clientMsgId, files) : [];
        const message = await messagesApi.send(targetChannel, {
          clientMsgId,
          content,
          ...(reply
            ? { replyToMessageId: reply.reply.messageId, mentionReplied: reply.mentionReplied }
            : {}),
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(gif ? { gif: { id: gif.id } } : {}),
        });
        uploaderRef.current.forget(clientMsgId);
        if (activeChannelRef.current !== targetChannel) return;
        dispatch({ type: 'send/success', message });
      } catch (error) {
        if (activeChannelRef.current !== targetChannel) return;
        const timedOutUntil = memberTimedOutUntil(error);
        if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
        if (
          error instanceof ApiError &&
          error.status === 403 &&
          optionsRef.current.onSendForbidden
        ) {
          deniedSendRef.current = {
            channelId: targetChannel,
            revision: optionsRef.current.permissionsRevision,
          };
          dispatch({ type: 'send/cancel', clientMsgId });
          optionsRef.current.onSendForbidden(content);
          return;
        }
        const blockedWords = blockedWordsFromError(error);
        if (blockedWords) {
          dispatch({
            type: 'send/error',
            clientMsgId,
            error: blockedWordsMessage(blockedWords),
            blocked: true,
          });
          return;
        }
        if (reply && isReplyTargetGone(error)) {
          // Reintentar la misma respuesta volvería a fallar: se ofrece descartarla.
          dispatch({
            type: 'send/error',
            clientMsgId,
            error: REPLY_TARGET_GONE_MESSAGE,
            blocked: true,
          });
          return;
        }
        // CA2/CA3: formato o tamaño no permitido. Reintentar igual volvería a fallar.
        const attachmentFailure =
          files.length > 0 ? attachmentSendFailure(error) : gif ? gifErrorFromApi(error) : null;
        if (attachmentFailure) {
          dispatch({
            type: 'send/error',
            clientMsgId,
            error: attachmentFailure.message,
            ...(attachmentFailure.rejected ? { blocked: true } : {}),
          });
          return;
        }
        dispatch({ type: 'send/error', clientMsgId, error: toMessage(error) });
      }
    },
    [],
  );

  const send = useCallback(
    async (content: string, options?: SendOptions) => {
      const trimmed = content.trim();
      const gif = options?.gif;
      // Un GIF va solo, sin archivos (messaging lo exige).
      const files = gif ? [] : (options?.attachments ?? []);
      // Con adjuntos o GIF el texto puede ir vacío (messaging lo acepta).
      if (
        (trimmed.length === 0 && files.length === 0 && !gif) ||
        trimmed.length > MAX_CONTENT_LENGTH
      )
        return;
      const reply = options?.replyTo
        ? { reply: options.replyTo, mentionReplied: options.mentionReplied ?? true }
        : undefined;
      // Todavía carga el historial: en vez de perder el envío, queda en cola y sale
      // solo al terminar (efecto de abajo), con los mismos chequeos de submit().
      if (
        activeChannelRef.current &&
        optionsRef.current.canSend === true &&
        stateRef.current.status === 'loading'
      ) {
        dispatch({
          type: 'send/queue',
          clientMsgId: newUUID(),
          content: trimmed,
          replyTo: reply,
          attachments: files,
          gif,
        });
        return;
      }
      await submit(newUUID(), trimmed, reply, files, gif);
    },
    [submit],
  );

  // Envía lo encolado durante la carga, de a uno y en el orden en que se escribió
  // (en paralelo el servidor podría guardarlos desordenados). Mismo clientMsgId que
  // el encolado: si algo se repite (StrictMode, reintento) el servidor no duplica.
  const flushingRef = useRef(false);
  const canSendNow = options.canSend;
  useEffect(() => {
    if (state.status === 'loading' || flushingRef.current) return;
    if (!state.pending.some((item) => item.status === 'queued')) return;

    if (state.status === 'error' || canSendNow === false) {
      // Sin historial o sin permiso: quedan como fallidos (reintentar o descartar).
      for (const item of state.pending) {
        if (item.status !== 'queued') continue;
        dispatch({
          type: 'send/error',
          clientMsgId: item.clientMsgId,
          error:
            state.status === 'error'
              ? 'No se pudo cargar el canal para enviarlo.'
              : 'No se pudo enviar el mensaje.',
        });
      }
      return;
    }

    flushingRef.current = true;
    void (async () => {
      try {
        for (;;) {
          const next = stateRef.current.pending.find((item) => item.status === 'queued');
          if (!next) break;
          await submit(
            next.clientMsgId,
            next.content,
            next.replyTo ?? undefined,
            next.attachments ?? [],
            next.gif,
          );
          // submit() no lo arrancó (p. ej. un 403 previo): no dejarlo en cola para siempre.
          const still = stateRef.current.pending.find(
            (item) => item.clientMsgId === next.clientMsgId,
          );
          if (still?.status === 'queued') {
            dispatch({
              type: 'send/error',
              clientMsgId: next.clientMsgId,
              error: 'No se pudo enviar el mensaje.',
            });
            stateRef.current = {
              ...stateRef.current,
              pending: stateRef.current.pending.map((item) =>
                item.clientMsgId === next.clientMsgId ? { ...item, status: 'failed' } : item,
              ),
            };
          }
        }
      } finally {
        flushingRef.current = false;
      }
    })();
  }, [state.pending, state.status, canSendNow, submit]);

  const retry = useCallback(
    async (clientMsgId: string) => {
      const pending = stateRef.current.pending.find((item) => item.clientMsgId === clientMsgId);
      // Un mensaje bloqueado por palabras prohibidas no se reenvía tal cual.
      if (!pending || pending.blocked) return;
      await submit(
        pending.clientMsgId,
        pending.content,
        pending.replyTo ?? undefined,
        pending.attachments ?? [],
        pending.gif,
      );
    },
    [submit],
  );

  const discard = useCallback((clientMsgId: string) => {
    const pending = stateRef.current.pending.find((item) => item.clientMsgId === clientMsgId);
    if (pending?.status !== 'failed') return;
    uploaderRef.current.forget(clientMsgId);
    dispatch({ type: 'send/cancel', clientMsgId });
  }, []);

  const edit = useCallback(async (messageId: string, content: string) => {
    const targetChannel = activeChannelRef.current;
    const trimmed = content.trim();
    if (!targetChannel || trimmed.length === 0 || trimmed.length > MAX_CONTENT_LENGTH) return;

    let message: Message;
    try {
      message = await messagesApi.edit(targetChannel, messageId, trimmed);
    } catch (error) {
      const timedOutUntil = memberTimedOutUntil(error);
      if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
      // La edición también pasa por el filtro: se informa el motivo en castellano.
      const blockedWords = blockedWordsFromError(error);
      if (blockedWords) throw new Error(blockedWordsMessage(blockedWords), { cause: error });
      throw error;
    }
    if (activeChannelRef.current !== targetChannel) return;
    dispatch({ type: 'message/upsert', message });
  }, []);

  const remove = useCallback(
    async (messageId: string) => {
      const targetChannel = activeChannelRef.current;
      if (!targetChannel) return;

      await messagesApi.remove(targetChannel, messageId);
      if (activeChannelRef.current !== targetChannel) return;

      const existing = stateRef.current.messages.find((message) => message.messageId === messageId);
      dispatch({
        type: 'message/deleted',
        messageId,
        authorId: existing?.authorId ?? currentUserId ?? '',
        edited: existing?.edited ?? false,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        byModerator: Boolean(existing && existing.authorId !== currentUserId),
      });
    },
    [currentUserId],
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      const targetChannel = activeChannelRef.current;
      if (!targetChannel || !currentUserId) return;

      const users = stateRef.current.reactionDetails[messageId]?.[emoji] ?? [];
      const alreadyReacted = users.includes(currentUserId);
      const makeEvent = (type: ReactionEvent['type']): ReactionEvent => ({
        eventId: newUUID(),
        type,
        channelId: targetChannel,
        messageId,
        emoji,
        userId: currentUserId,
      });

      // Optimista: los eventos de reacción son idempotentes por (messageId, emoji, userId).
      dispatch({
        type: 'reaction/event',
        event: makeEvent(alreadyReacted ? 'reaction.removed' : 'reaction.added'),
      });

      try {
        if (alreadyReacted) {
          await messagesApi.removeReaction(targetChannel, messageId, emoji);
        } else {
          await messagesApi.addReaction(targetChannel, messageId, emoji);
        }
      } catch (error) {
        if (activeChannelRef.current === targetChannel) {
          dispatch({
            type: 'reaction/event',
            event: makeEvent(alreadyReacted ? 'reaction.added' : 'reaction.removed'),
          });
        }
        const timedOutUntil = memberTimedOutUntil(error);
        if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
        throw error;
      }
    },
    [currentUserId],
  );

  const createPoll = useCallback(async (input: CreatePollInput) => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    let message: Message;
    try {
      message = await messagesApi.send(targetChannel, {
        clientMsgId: newUUID(),
        content: input.question.trim(),
        poll: input,
      });
    } catch (error) {
      const timedOutUntil = memberTimedOutUntil(error);
      if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
      const blockedWords = blockedWordsFromError(error);
      if (blockedWords) throw new Error(blockedWordsMessage(blockedWords), { cause: error });
      throw error;
    }
    if (activeChannelRef.current !== targetChannel) return;
    dispatch({ type: 'send/success', message });
  }, []);

  const votePoll = useCallback(async (messageId: string, answerIds: number[]) => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    try {
      const result =
        answerIds.length === 0
          ? await messagesApi.removePollVote(targetChannel, messageId)
          : await messagesApi.votePoll(targetChannel, messageId, answerIds);
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'poll/updated', messageId, poll: result.poll });
    } catch (error) {
      const timedOutUntil = memberTimedOutUntil(error);
      if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
      throw error;
    }
  }, []);

  const endPoll = useCallback(async (messageId: string) => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    const result = await messagesApi.endPoll(targetChannel, messageId);
    if (activeChannelRef.current !== targetChannel) return;
    dispatch({ type: 'poll/updated', messageId, poll: result.poll });
  }, []);

  const loadPins = useCallback(async () => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    const result = await messagesApi.listPins(targetChannel);
    if (activeChannelRef.current !== targetChannel) return;
    dispatch({ type: 'pins/loaded', pins: result.items });
  }, []);

  const pin = useCallback(async (messageId: string) => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    try {
      const result = await messagesApi.pin(targetChannel, messageId);
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({
        type: 'pin/added',
        pin: {
          messageId: result.messageId,
          pinnedBy: result.pinnedBy,
          pinnedAt: result.pinnedAt,
          message: result.message,
        },
        systemMessage: result.systemMessage ?? null,
      });
    } catch (error) {
      const timedOutUntil = memberTimedOutUntil(error);
      if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
      throw error;
    }
  }, []);

  const unpin = useCallback(async (messageId: string) => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel) return;
    try {
      await messagesApi.unpin(targetChannel, messageId);
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'pin/removed', messageId });
    } catch (error) {
      const timedOutUntil = memberTimedOutUntil(error);
      if (timedOutUntil) optionsRef.current.onMemberTimedOut?.(timedOutUntil);
      throw error;
    }
  }, []);

  const loadOlder = useCallback(async () => {
    const { nextCursor, hasMore, isLoadingOlder, status } = stateRef.current;
    const targetChannel = activeChannelRef.current;
    if (!targetChannel || !hasMore || isLoadingOlder || !nextCursor || status === 'loading') return;

    dispatch({ type: 'older/start' });
    try {
      const page = await messagesApi.getHistory(targetChannel, {
        limit: HISTORY_PAGE_SIZE,
        direction: 'before',
        cursor: nextCursor,
      });
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'older/success', items: page.items, nextCursor: page.nextCursor });
    } catch (error) {
      if (activeChannelRef.current !== targetChannel) return;
      dispatch({ type: 'older/error', error: reportReadFailure(error) });
    }
  }, [reportReadFailure]);

  const loadReactions = useCallback(async (messageId: string) => {
    const result = await messagesApi.getReactions(messageId);
    dispatch({ type: 'reactions/loaded', messageId, reactions: result.reactions });
  }, []);

  const catchUp = useCallback(async () => {
    const targetChannel = activeChannelRef.current;
    const known = stateRef.current.messages;
    const latest = known.length > 0 ? known[known.length - 1].messageId : null;
    if (!targetChannel || !latest) return;

    let cursor = latest;
    try {
      for (let page = 0; page < MAX_CATCH_UP_PAGES; page += 1) {
        const result = await messagesApi.getHistory(targetChannel, {
          limit: HISTORY_PAGE_SIZE,
          direction: 'after',
          cursor,
        });
        if (activeChannelRef.current !== targetChannel) return;
        if (result.items.length === 0) return;

        dispatch({ type: 'resume/success', items: result.items });
        cursor = result.items[result.items.length - 1].messageId;
        if (result.items.length < HISTORY_PAGE_SIZE) return;
      }
    } catch (error) {
      if (activeChannelRef.current !== targetChannel) return;
      if (error instanceof ApiError && error.status === 403) {
        dispatch({ type: 'load/error', error: reportReadFailure(error) });
      }
      // El resume no debe romper la UI: el próximo reconnect lo reintenta.
    }
  }, [reportReadFailure]);

  const resync = useCallback(async () => {
    const targetChannel = activeChannelRef.current;
    if (!targetChannel || stateRef.current.status !== 'ready') return;
    const generation = resyncGenerationRef.current;
    // Cambió de canal o de hilo, o se desmontó: la respuesta ya no es de esta vista.
    const isCurrent = () =>
      resyncGenerationRef.current === generation && activeChannelRef.current === targetChannel;
    resyncAbortRef.current?.abort();
    const controller = new AbortController();
    resyncAbortRef.current = controller;
    const events = inFlightRef.current.open();
    try {
      // Lo nuevo, como siempre.
      await catchUp();
      if (!isCurrent()) return;
      const known = stateRef.current.messages;
      if (known.length === 0) return;
      const oldestKnown = known[0];

      // La ventana cargada, desde lo más reciente hacia atrás, hasta cubrir el mensaje
      // más viejo en memoria o el tope.
      const items: Message[] = [];
      let cursor: string | null = null;
      let covered = false;
      for (let page = 0; page < MAX_RESYNC_PAGES && !covered; page += 1) {
        const result = await messagesApi.getHistory(
          targetChannel,
          { limit: RESYNC_PAGE_SIZE, direction: 'before', ...(cursor ? { cursor } : {}) },
          controller.signal,
        );
        if (!isCurrent()) return;
        items.push(...result.items);
        covered =
          !result.nextCursor ||
          result.items.some(
            (item) =>
              item.createdAt < oldestKnown.createdAt || item.messageId === oldestKnown.messageId,
          );
        cursor = result.nextCursor;
      }
      // Abierto en un mensaje viejo (búsqueda, notificación) fuera del tope: su zona.
      const aroundId = optionsRef.current.initialMessageId;
      if (!covered && aroundId && known.some((message) => message.messageId === aroundId)) {
        const result = await messagesApi.getHistory(
          targetChannel,
          { around: aroundId },
          controller.signal,
        );
        if (!isCurrent()) return;
        items.push(...result.items);
      }

      dispatch({ type: 'resync/success', items });
      // Lo que llegó por el socket durante el resync es más nuevo que la respuesta.
      events.forEach(dispatch);
    } catch (error) {
      if (!isCurrent() || controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 403) {
        dispatch({ type: 'load/error', error: reportReadFailure(error) });
      }
      // Como el catchUp: no rompe la UI; la próxima reconexión lo reintenta.
    } finally {
      inFlightRef.current.close(events);
      if (resyncAbortRef.current === controller) resyncAbortRef.current = null;
    }
  }, [catchUp, reportReadFailure]);

  /** Aplica la acción de un evento del socket y la anota para un resync en curso. */
  const applyLive = useCallback((action: ConversationAction) => {
    inFlightRef.current.record(action);
    dispatch(action);
  }, []);

  const applyMessageEvent = useCallback(
    (event: MessageEvent) => {
      if (event.channelId !== activeChannelRef.current) return;
      applyLive({ type: 'message/event', event });
    },
    [applyLive],
  );

  const applyReactionEvent = useCallback(
    (event: ReactionEvent) => {
      if (event.channelId !== activeChannelRef.current) return;
      applyLive({ type: 'reaction/event', event });
    },
    [applyLive],
  );

  const applyPollEvent = useCallback(
    (event: PollEvent) => {
      if (event.channelId !== activeChannelRef.current) return;
      applyLive({ type: 'poll/updated', messageId: event.messageId, poll: event.poll });
    },
    [applyLive],
  );

  const applyPinEvent = useCallback(
    (event: PinEvent) => {
      if (event.channelId !== activeChannelRef.current) return;
      if (event.type === 'message.pinned') {
        applyLive({
          type: 'pin/added',
          pin: {
            messageId: event.messageId,
            pinnedBy: event.userId,
            pinnedAt: event.pinnedAt,
            message: event.message,
          },
          systemMessage: event.systemMessage ?? null,
        });
      } else {
        applyLive({ type: 'pin/removed', messageId: event.messageId });
      }
    },
    [applyLive],
  );

  const lastMessageId = useMemo(
    () => (state.messages.length > 0 ? state.messages[state.messages.length - 1].messageId : null),
    [state.messages],
  );

  return {
    messages: state.messages,
    pending: state.pending,
    isLoading: state.status === 'loading',
    error: state.status === 'error' ? state.error : null,
    isLoadingOlder: state.isLoadingOlder,
    olderError: state.olderError,
    hasMore: state.hasMore,
    lastMessageId,
    reactionDetails: state.reactionDetails,
    send,
    retry,
    discard,
    edit,
    remove,
    toggleReaction,
    createPoll,
    votePoll,
    endPoll,
    pins: state.pins,
    loadPins,
    pin,
    unpin,
    loadOlder,
    loadReactions,
    reload,
    catchUp,
    resync,
    applyMessageEvent,
    applyReactionEvent,
    applyPollEvent,
    applyPinEvent,
  };
}
