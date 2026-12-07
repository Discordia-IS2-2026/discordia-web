import type { AttachmentFile } from '../attachments/attachments';
import type {
  Gif,
  Message,
  MessageEvent,
  MessageReply,
  PinnedMessage,
  Poll,
  Reaction,
  ReactionEvent,
} from '../types/message';

/** A qué se responde (para el envío optimista y para reintentar igual). */
export interface PendingReply {
  reply: MessageReply;
  mentionReplied: boolean;
}

export interface PendingMessage {
  clientMsgId: string;
  content: string;
  /** Respuesta en curso: el pendiente muestra la cita y el reintento la conserva. */
  replyTo?: PendingReply | null;
  /** Archivos del envío: el pendiente los muestra y el reintento los conserva. */
  attachments?: AttachmentFile[];
  /** GIF del envío (en lugar de archivos): el pendiente lo muestra y el reintento lo conserva. */
  gif?: Gif;
  /**
   * `queued`: se mandó antes de que terminara de cargar el historial y sale solo
   * cuando termina (useChannelConversation). Se muestra igual que `pending`.
   */
  status: 'queued' | 'pending' | 'failed';
  error: string | null;
  /**
   * El servidor lo rechazó por palabras prohibidas: reintentar el mismo texto
   * volvería a fallar, así que la UI ofrece descartarlo en vez de reintentar.
   */
  blocked?: boolean;
}

export interface ConversationState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  messages: Message[];
  pending: PendingMessage[];
  nextCursor: string | null;
  hasMore: boolean;
  isLoadingOlder: boolean;
  olderError: string | null;
  /** Desglose observado por mensaje/emoji. Sólo contiene lo visto vía eventos o `loadReactions`. */
  reactionDetails: Record<string, Record<string, string[]>>;
  /** Fijados del canal, del más reciente al más viejo; null hasta que se cargan. */
  pins: PinnedMessage[] | null;
}

export const initialConversationState: ConversationState = {
  status: 'loading',
  error: null,
  messages: [],
  pending: [],
  nextCursor: null,
  hasMore: false,
  isLoadingOlder: false,
  olderError: null,
  reactionDetails: {},
  pins: null,
};

export type ConversationAction =
  | { type: 'reset' }
  | { type: 'load/start' }
  | { type: 'load/success'; items: Message[]; nextCursor: string | null }
  | { type: 'load/error'; error: string }
  | { type: 'resume/success'; items: Message[] }
  /** Resync al reconectar: actualiza solo los mensajes que ya están en memoria. */
  | { type: 'resync/success'; items: Message[] }
  | { type: 'older/start' }
  | { type: 'older/success'; items: Message[]; nextCursor: string | null }
  | { type: 'older/error'; error: string }
  | {
      type: 'send/start';
      clientMsgId: string;
      content: string;
      replyTo?: PendingReply | null;
      attachments?: AttachmentFile[];
      gif?: Gif;
    }
  | {
      type: 'send/queue';
      clientMsgId: string;
      content: string;
      replyTo?: PendingReply | null;
      attachments?: AttachmentFile[];
      gif?: Gif;
    }
  | { type: 'send/success'; message: Message }
  | { type: 'send/error'; clientMsgId: string; error: string; blocked?: boolean }
  | { type: 'send/cancel'; clientMsgId: string }
  | { type: 'message/upsert'; message: Message }
  | {
      type: 'message/deleted';
      messageId: string;
      authorId: string;
      edited: boolean;
      createdAt: string;
      byModerator?: boolean;
    }
  | { type: 'message/event'; event: MessageEvent }
  | { type: 'reaction/event'; event: ReactionEvent }
  | { type: 'reactions/loaded'; messageId: string; reactions: Reaction[] }
  | { type: 'poll/updated'; messageId: string; poll: Poll }
  | { type: 'pins/loaded'; pins: PinnedMessage[] }
  | { type: 'pin/added'; pin: PinnedMessage; systemMessage?: Message | null }
  | { type: 'pin/removed'; messageId: string };

const compareMessages = (first: Message, second: Message): number => {
  if (first.createdAt !== second.createdAt) {
    return first.createdAt < second.createdAt ? -1 : 1;
  }
  return first.messageId.localeCompare(second.messageId);
};

/** Merge por `messageId` (el último gana) y orden cronológico ascendente. */
export const mergeMessages = (current: Message[], incoming: Message[]): Message[] => {
  const byId = new Map<string, Message>();
  for (const message of current) {
    byId.set(message.messageId, message);
  }
  for (const message of incoming) {
    byId.set(message.messageId, message);
  }
  return [...byId.values()].sort(compareMessages);
};

/**
 * Los eventos del WebSocket (y la respuesta HTTP de un edit) pueden llegar
 * desordenados. Una versión es vieja si no puede ser posterior a la que ya
 * tenemos: un `message.created` siempre es la primera versión del mensaje, y
 * un mensaje borrado nunca vuelve a estar vivo.
 */
const isStale = (
  existing: Message | undefined,
  incoming: Pick<Message, 'deleted'>,
  eventType?: MessageEvent['type'],
): boolean => {
  if (!existing) return false;
  if (eventType === 'message.created') return true;
  return existing.deleted && !incoming.deleted;
};

const findMessage = (messages: Message[], messageId: string): Message | undefined =>
  messages.find((message) => message.messageId === messageId);

const removePending = (pending: PendingMessage[], clientMsgId?: string): PendingMessage[] =>
  clientMsgId ? pending.filter((item) => item.clientMsgId !== clientMsgId) : pending;

const eventToMessage = (event: MessageEvent, existing: Message | undefined): Message => ({
  messageId: event.messageId,
  channelId: event.channelId,
  authorId: event.authorId,
  content: event.content,
  mentions: event.deleted ? [] : (event.mentions ?? existing?.mentions ?? []),
  mentionedRoles: event.deleted ? [] : (event.mentionedRoles ?? existing?.mentionedRoles ?? []),
  mentionsEveryone: event.deleted
    ? false
    : (event.mentionsEveryone ?? existing?.mentionsEveryone ?? false),
  // updated/deleted no traen la cita: se conserva la que ya había.
  replyTo: event.deleted ? null : (event.replyTo ?? existing?.replyTo ?? null),
  // Solo message.created trae la encuesta: updated/deleted conservan la que había.
  ...(event.deleted
    ? existing?.poll !== undefined
      ? { poll: null }
      : {}
    : event.poll
      ? { poll: event.poll }
      : existing?.poll !== undefined
        ? { poll: existing.poll }
        : {}),
  // Ídem: los adjuntos solo vienen en message.created.
  attachments: event.deleted ? [] : (event.attachments ?? existing?.attachments ?? []),
  // Ídem la marca de reenvío (un borrado no la trae).
  ...(!event.deleted && (event.forwarded ?? existing?.forwarded)
    ? { forwarded: event.forwarded ?? existing?.forwarded }
    : {}),
  // Las vistas previas llegan solas en un message.updated; el resto las conserva.
  ...(!event.deleted && (event.embeds ?? existing?.embeds)?.length
    ? { embeds: event.embeds ?? existing?.embeds }
    : {}),
  // Los botones: ídem (un `[]` los saca, p. ej. el reproductor de la canción anterior).
  ...(!event.deleted && (event.components ?? existing?.components)?.length
    ? { components: event.components ?? existing?.components }
    : {}),
  edited: event.edited,
  deleted: event.deleted,
  // Un messaging viejo no lo manda: queda lo que ya se sabía.
  ...(event.deleted && (event.byModerator ?? existing?.byModerator) ? { byModerator: true } : {}),
  // Los eventos de mensajes no traen `pinned`: se conserva (un borrado deja de estarlo).
  ...(existing?.pinned && !event.deleted ? { pinned: true } : {}),
  createdAt: event.createdAt,
  reactionsCount: event.deleted ? 0 : (existing?.reactionsCount ?? 0),
  clientMsgId: event.clientMsgId ?? existing?.clientMsgId,
});

const applyReactionsLoaded = (
  messages: Message[],
  messageId: string,
  reactions: Reaction[],
): Message[] => {
  let total = 0;
  for (const reaction of reactions) {
    total += reaction.count;
  }
  return messages.map((message) =>
    message.messageId === messageId ? { ...message, reactionsCount: total } : message,
  );
};

const reactionsToDetail = (reactions: Reaction[]): Record<string, string[]> => {
  const byEmoji: Record<string, string[]> = {};
  for (const reaction of reactions) {
    byEmoji[reaction.emoji] = reaction.userIds;
  }
  return byEmoji;
};

/**
 * Respuestas y eventos que no traen `pinned` (editar, dm.updated): se conserva
 * el que ya se conocía, salvo que el mensaje se haya borrado.
 */
const keepKnownPin = (messages: Message[], incoming: Message): Message =>
  incoming.pinned === undefined &&
  !incoming.deleted &&
  findMessage(messages, incoming.messageId)?.pinned
    ? { ...incoming, pinned: true }
    : incoming;

const setPinned = (messages: Message[], messageId: string, pinned: boolean): Message[] => {
  let changed = false;
  const next = messages.map((message) => {
    if (message.messageId !== messageId || Boolean(message.pinned) === pinned) return message;
    if (pinned && message.deleted) return message;
    changed = true;
    return { ...message, pinned };
  });
  return changed ? next : messages;
};

/**
 * La lista de fijados muestra el mensaje: un borrado sale de la lista y una
 * edición actualiza su contenido.
 */
const syncPinnedMessages = (state: ConversationState): ConversationState => {
  if (!state.pins || state.pins.length === 0) return state;
  let changed = false;
  const pins = state.pins.flatMap((pin) => {
    const current = findMessage(state.messages, pin.messageId);
    if (
      !current ||
      (!current.deleted &&
        current.content === pin.message.content &&
        current.edited === pin.message.edited &&
        current.poll === pin.message.poll)
    )
      return [pin];
    changed = true;
    return current.deleted ? [] : [{ ...pin, message: { ...current, pinned: true } }];
  });
  return changed ? { ...state, pins } : state;
};

export const conversationReducer = (
  state: ConversationState,
  action: ConversationAction,
): ConversationState => {
  const next = reduceConversation(state, action);
  return next === state || next.pins === null ? next : syncPinnedMessages(next);
};

const reduceConversation = (
  state: ConversationState,
  action: ConversationAction,
): ConversationState => {
  switch (action.type) {
    case 'reset':
      return initialConversationState;

    case 'load/start':
      return { ...initialConversationState, status: 'loading' };

    case 'load/success':
      return {
        ...state,
        status: 'ready',
        error: null,
        messages: mergeMessages(state.messages, action.items),
        nextCursor: action.nextCursor,
        hasMore: action.nextCursor !== null,
      };

    case 'load/error':
      return { ...state, status: 'error', error: action.error };

    case 'resume/success':
      return { ...state, messages: mergeMessages(state.messages, action.items) };

    case 'resync/success': {
      // Lo que dice el servidor de los ids ya cargados: contenido, edited, deleted,
      // byModerator... Sin agregar mensajes (no mueve el scroll) ni tocar los
      // pendientes; un borrado nunca vuelve a estar vivo (como isStale).
      const fresh = new Map(action.items.map((message) => [message.messageId, message]));
      let changed = false;
      const messages = state.messages.map((message) => {
        const update = fresh.get(message.messageId);
        if (!update || (message.deleted && !update.deleted)) return message;
        if (JSON.stringify(update) === JSON.stringify(message)) return message;
        changed = true;
        return update;
      });
      return changed ? { ...state, messages } : state;
    }

    case 'older/start':
      return { ...state, isLoadingOlder: true, olderError: null };

    case 'older/success':
      return {
        ...state,
        isLoadingOlder: false,
        messages: mergeMessages(action.items, state.messages),
        nextCursor: action.nextCursor,
        hasMore: action.nextCursor !== null,
      };

    case 'older/error':
      return { ...state, isLoadingOlder: false, olderError: action.error };

    case 'send/start': {
      const withoutDuplicate = removePending(state.pending, action.clientMsgId);
      return {
        ...state,
        pending: [
          ...withoutDuplicate,
          {
            clientMsgId: action.clientMsgId,
            content: action.content,
            replyTo: action.replyTo ?? null,
            ...(action.attachments?.length ? { attachments: action.attachments } : {}),
            ...(action.gif ? { gif: action.gif } : {}),
            status: 'pending',
            error: null,
          },
        ],
      };
    }

    case 'send/queue':
      return {
        ...state,
        pending: [
          ...removePending(state.pending, action.clientMsgId),
          {
            clientMsgId: action.clientMsgId,
            content: action.content,
            replyTo: action.replyTo ?? null,
            ...(action.attachments?.length ? { attachments: action.attachments } : {}),
            ...(action.gif ? { gif: action.gif } : {}),
            status: 'queued',
            error: null,
          },
        ],
      };

    case 'send/success':
      return {
        ...state,
        messages: mergeMessages(state.messages, [keepKnownPin(state.messages, action.message)]),
        pending: removePending(state.pending, action.message.clientMsgId),
      };

    case 'send/cancel':
      return { ...state, pending: removePending(state.pending, action.clientMsgId) };

    case 'send/error':
      return {
        ...state,
        pending: state.pending.map((item) =>
          item.clientMsgId === action.clientMsgId
            ? {
                ...item,
                status: 'failed',
                error: action.error,
                ...(action.blocked ? { blocked: true } : {}),
              }
            : item,
        ),
      };

    case 'message/upsert': {
      const existing = findMessage(state.messages, action.message.messageId);
      if (isStale(existing, action.message)) {
        return state;
      }
      // La respuesta de editar no trae `pinned`: se conserva el que había.
      return {
        ...state,
        messages: mergeMessages(state.messages, [keepKnownPin(state.messages, action.message)]),
      };
    }

    case 'message/deleted': {
      const existing = state.messages.find((message) => message.messageId === action.messageId);
      const deletedMessage: Message = {
        messageId: action.messageId,
        channelId: existing?.channelId ?? '',
        authorId: action.authorId,
        content: '',
        mentions: [],
        mentionedRoles: [],
        mentionsEveryone: false,
        ...(existing?.poll !== undefined ? { poll: null } : {}),
        attachments: [],
        edited: action.edited,
        deleted: true,
        ...(action.byModerator ? { byModerator: true } : {}),
        createdAt: action.createdAt,
        reactionsCount: 0,
      };
      const restReactions = { ...state.reactionDetails };
      delete restReactions[action.messageId];
      return {
        ...state,
        messages: mergeMessages(state.messages, [deletedMessage]),
        reactionDetails: restReactions,
      };
    }

    case 'message/event': {
      const { event } = action;
      const existing = findMessage(state.messages, event.messageId);
      if (isStale(existing, event, event.type)) {
        // El mensaje ya está confirmado: sólo se limpia el pending del autor.
        return { ...state, pending: removePending(state.pending, event.clientMsgId) };
      }
      const nextMessage = eventToMessage(event, existing);
      return {
        ...state,
        messages: mergeMessages(state.messages, [nextMessage]),
        pending: removePending(state.pending, event.clientMsgId),
      };
    }

    case 'reaction/event': {
      const { event } = action;
      const detail = state.reactionDetails[event.messageId] ?? {};
      const users = new Set(detail[event.emoji] ?? []);

      let delta = 0;
      if (event.type === 'reaction.added') {
        if (!users.has(event.userId)) {
          users.add(event.userId);
          delta = 1;
        }
      } else if (users.has(event.userId)) {
        users.delete(event.userId);
        delta = -1;
      }

      const nextDetails = {
        ...state.reactionDetails,
        [event.messageId]: { ...detail, [event.emoji]: [...users] },
      };

      return {
        ...state,
        reactionDetails: nextDetails,
        messages:
          delta === 0
            ? state.messages
            : state.messages.map((message) =>
                message.messageId === event.messageId
                  ? { ...message, reactionsCount: Math.max(0, message.reactionsCount + delta) }
                  : message,
              ),
      };
    }

    case 'reactions/loaded':
      return {
        ...state,
        messages: applyReactionsLoaded(state.messages, action.messageId, action.reactions),
        reactionDetails: {
          ...state.reactionDetails,
          [action.messageId]: reactionsToDetail(action.reactions),
        },
      };

    case 'poll/updated': {
      // Votos y fin llegan con la encuesta completa: gana la última. Un mensaje
      // borrado no la recupera.
      let changed = false;
      const messages = state.messages.map((message) => {
        if (message.messageId !== action.messageId || message.deleted || !message.poll) {
          return message;
        }
        changed = true;
        return { ...message, poll: action.poll };
      });
      return changed ? { ...state, messages } : state;
    }

    case 'pins/loaded':
      return { ...state, pins: action.pins };

    case 'pin/added': {
      // El aviso "X fijó un mensaje" entra al historial como un mensaje más.
      const withNotice =
        action.systemMessage && !findMessage(state.messages, action.systemMessage.messageId)
          ? mergeMessages(state.messages, [action.systemMessage])
          : state.messages;
      const messages = setPinned(withNotice, action.pin.messageId, true);
      if (!state.pins) return messages === state.messages ? state : { ...state, messages };
      const pins = [
        { ...action.pin, message: { ...action.pin.message, pinned: true } },
        ...state.pins.filter((pin) => pin.messageId !== action.pin.messageId),
      ].sort((a, b) => b.pinnedAt.localeCompare(a.pinnedAt));
      return { ...state, messages, pins };
    }

    case 'pin/removed': {
      const messages = setPinned(state.messages, action.messageId, false);
      const pins = state.pins?.filter((pin) => pin.messageId !== action.messageId) ?? null;
      if (messages === state.messages && pins?.length === state.pins?.length) return state;
      return { ...state, messages, pins };
    }

    default:
      return state;
  }
};
