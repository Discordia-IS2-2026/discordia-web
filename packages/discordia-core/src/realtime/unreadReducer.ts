import { timeuuidToMillis } from './timeuuid';
import type {
  ChannelActivityEvent,
  DmActivityEvent,
  DmReadStateUpdatedEvent,
  MentionReceivedEvent,
  ReadStateUpdatedEvent,
  UnreadDirect,
  UnreadEntry,
  UnreadServer,
} from '../types/readState';

/**
 * Estado de no leídos. Además de los canales sin leer guarda hasta dónde se
 * leyó cada canal (`readUpTo`) y todo (`readAllUpTo`), en milisegundos de
 * timestamps del servidor (nunca del reloj del cliente). Esas marcas son las
 * que impiden que un GET que salió antes de un ack vuelva a marcar el canal:
 * solo cuenta como sin leer lo que es posterior a la marca.
 *
 * Cada canal sin leer lleva su `mentionCount`. El total por servidor no se
 * guarda: se deriva sumando sus canales (`serverMentionCounts`).
 *
 * Los DMs siguen la misma lógica por conversación (un "canal sin servidor"):
 * `directs` guarda las conversaciones con DMs sin leer y su `unreadCount`, y
 * `directReadUpTo` hasta dónde se leyó cada una. `readAllUpTo` vale para todo.
 * GET /read-states no trae el punto de lectura de las conversaciones: solo se
 * conoce por dm_read_state.updated o por un ack local.
 */
export interface UnreadState {
  entries: ReadonlyMap<string, TrackedEntry>;
  readUpTo: ReadonlyMap<string, number>;
  readAllUpTo: number | null;
  directs: ReadonlyMap<string, TrackedDirect>;
  directReadUpTo: ReadonlyMap<string, number>;
  /** Contador de cambios hechos por eventos del socket (ver `snapshot`). */
  seq: number;
}

interface TrackedEntry extends UnreadEntry {
  /** `seq` del evento que dejó esta entrada; 0 si vino de un GET. */
  seq: number;
  /**
   * messageIds de las menciones sumadas por el socket desde el último GET: un
   * `mention.received` repetido no suma dos veces.
   */
  countedMentions: ReadonlySet<string>;
}

const NO_MENTIONS: ReadonlySet<string> = new Set();

interface TrackedDirect {
  lastMessageAt: string;
  unreadCount: number;
  /** `seq` del evento que dejó esta entrada; 0 si vino de un GET. */
  seq: number;
  /** messageIds sumados por dm.activity desde el último GET: un evento repetido no suma. */
  counted: ReadonlySet<string>;
}

export interface DirectActivityContext {
  currentUserId: string | null;
  /** Conversación abierta en pantalla (null si ninguna). */
  activeConversationId: string | null;
  isVisible: boolean;
}

export interface ActivityContext {
  currentUserId: string | null;
  /** Canal abierto en pantalla (null si ninguno). */
  activeChannelId: string | null;
  isVisible: boolean;
}

export type UnreadAction =
  | { type: 'reset' }
  /** GET /read-states. `since`: el `seq` al momento de pedirlo. */
  | { type: 'snapshot'; servers: UnreadServer[]; directs?: UnreadDirect[]; since: number }
  | { type: 'activity'; event: ChannelActivityEvent; context: ActivityContext }
  | { type: 'mentionReceived'; event: MentionReceivedEvent; context: ActivityContext }
  | { type: 'readStateUpdated'; event: ReadStateUpdatedEvent }
  | { type: 'ack'; channelId: string; lastMessageId: string }
  | { type: 'ackAll' }
  /** Un ack falló: vuelve a la marca anterior si nadie la movió desde entonces. */
  | {
      type: 'ackFailed';
      channelId: string;
      applied: number | undefined;
      previous: number | undefined;
    }
  | { type: 'ackAllFailed'; applied: number | null; previous: number | null }
  /** El usuario dejó de ser miembro del servidor: sus canales ya no cuentan. */
  | { type: 'serverRemoved'; serverId: string }
  | { type: 'dmActivity'; event: DmActivityEvent; context: DirectActivityContext }
  | { type: 'dmReadStateUpdated'; event: DmReadStateUpdatedEvent }
  | { type: 'ackDirect'; conversationId: string; lastMessageId: string }
  /** Un ack de DM falló: vuelve a la marca anterior si nadie la movió desde entonces. */
  | {
      type: 'ackDirectFailed';
      conversationId: string;
      applied: number | undefined;
      previous: number | undefined;
    };

export const initialUnreadState: UnreadState = {
  entries: new Map(),
  readUpTo: new Map(),
  readAllUpTo: null,
  directs: new Map(),
  directReadUpTo: new Map(),
  seq: 0,
};

const millis = (iso: string): number => {
  const value = Date.parse(iso);
  return Number.isNaN(value) ? 0 : value;
};

const maxOf = (current: number | null | undefined, next: number): number =>
  current === null || current === undefined ? next : Math.max(current, next);

/** Hasta dónde está leído el canal: el mayor entre su marca y la de "todo leído". */
const watermark = (state: UnreadState, channelId: string): number =>
  Math.max(state.readUpTo.get(channelId) ?? -Infinity, state.readAllUpTo ?? -Infinity);

const isAfterWatermark = (state: UnreadState, channelId: string, lastMessageAt: string) =>
  millis(lastMessageAt) > watermark(state, channelId);

/** Saca los canales leídos hasta su marca (después de subir una). */
const dropRead = (state: UnreadState): UnreadState => {
  const entries = new Map<string, TrackedEntry>();
  for (const [channelId, entry] of state.entries) {
    if (isAfterWatermark(state, channelId, entry.lastMessageAt)) entries.set(channelId, entry);
  }
  return entries.size === state.entries.size ? state : { ...state, entries };
};

/** mentionCount en 0 en todos los canales que siguen sin leer. */
const withoutMentions = (state: UnreadState): UnreadState => {
  if (![...state.entries.values()].some((entry) => entry.mentionCount > 0)) return state;
  const entries = new Map<string, TrackedEntry>();
  for (const [channelId, entry] of state.entries) {
    entries.set(channelId, entry.mentionCount > 0 ? { ...entry, mentionCount: 0 } : entry);
  }
  return { ...state, entries };
};

const raiseChannelMark = (state: UnreadState, channelId: string, readAt: number): UnreadState => {
  const readUpTo = new Map(state.readUpTo);
  readUpTo.set(channelId, maxOf(state.readUpTo.get(channelId), readAt));
  return dropRead({ ...state, readUpTo });
};

/** Hasta dónde está leída la conversación: su marca o la de "todo leído". */
const directWatermark = (state: UnreadState, conversationId: string): number =>
  Math.max(state.directReadUpTo.get(conversationId) ?? -Infinity, state.readAllUpTo ?? -Infinity);

const isAfterDirectWatermark = (state: UnreadState, conversationId: string, at: string) =>
  millis(at) > directWatermark(state, conversationId);

/** Marca que deja un ack de DM: el timestamp del timeuuid o el último mensaje conocido. */
export function ackDirectWatermark(
  state: UnreadState,
  conversationId: string,
  lastMessageId: string,
): number | undefined {
  const fromId = timeuuidToMillis(lastMessageId);
  const known = state.directs.get(conversationId);
  const readAt = fromId ?? (known ? millis(known.lastMessageAt) : undefined);
  const current = state.directReadUpTo.get(conversationId);
  return readAt === undefined ? current : maxOf(current, readAt);
}

/**
 * Marca que deja un ack: el timestamp del timeuuid acked o, si no es un
 * timeuuid, el último mensaje conocido del canal. Nunca el reloj del cliente.
 */
export function ackWatermark(
  state: UnreadState,
  channelId: string,
  lastMessageId: string,
): number | undefined {
  const fromId = timeuuidToMillis(lastMessageId);
  const known = state.entries.get(channelId);
  const readAt = fromId ?? (known ? millis(known.lastMessageAt) : undefined);
  return readAt === undefined
    ? state.readUpTo.get(channelId)
    : maxOf(state.readUpTo.get(channelId), readAt);
}

/** Marca de "todo leído" que deja un ack-all: el mensaje más nuevo conocido. */
export function ackAllWatermark(state: UnreadState): number | null {
  let newest = state.readAllUpTo;
  for (const entry of state.entries.values()) newest = maxOf(newest, millis(entry.lastMessageAt));
  for (const direct of state.directs.values()) newest = maxOf(newest, millis(direct.lastMessageAt));
  return newest;
}

export function unreadReducer(state: UnreadState, action: UnreadAction): UnreadState {
  switch (action.type) {
    case 'reset':
      return initialUnreadState;

    case 'snapshot': {
      // El GET es la verdad del servidor al momento de responder, filtrada por
      // las marcas locales (acks que el GET todavía no veía). Las entradas que
      // dejó el socket después de pedirlo se conservan si son más nuevas.
      const entries = new Map<string, TrackedEntry>();
      for (const server of action.servers) {
        for (const channel of server.channels) {
          if (!isAfterWatermark(state, channel.channelId, channel.lastMessageAt)) continue;
          entries.set(channel.channelId, {
            serverId: server.serverId,
            lastMessageId: channel.lastMessageId,
            lastMessageAt: channel.lastMessageAt,
            // Un backend anterior a las menciones no lo manda.
            mentionCount: channel.mentionCount ?? 0,
            seq: 0,
            countedMentions: NO_MENTIONS,
          });
        }
      }
      for (const [channelId, entry] of state.entries) {
        if (entry.seq <= action.since) continue;
        const fromSnapshot = entries.get(channelId);
        if (!fromSnapshot || millis(entry.lastMessageAt) > millis(fromSnapshot.lastMessageAt)) {
          // El GET puede ya contar menciones que el socket también sumó: el
          // mayor de los dos no cuenta ninguna dos veces.
          entries.set(channelId, {
            ...entry,
            mentionCount: Math.max(entry.mentionCount, fromSnapshot?.mentionCount ?? 0),
          });
        }
      }

      // Lo mismo para los DMs. El GET no trae el punto de lectura: una
      // conversación cuyo último mensaje no supera la marca local ya está leída.
      const directs = new Map<string, TrackedDirect>();
      for (const direct of action.directs ?? []) {
        if (direct.unreadCount <= 0) continue;
        if (!isAfterDirectWatermark(state, direct.conversationId, direct.lastMessageAt)) continue;
        directs.set(direct.conversationId, {
          lastMessageAt: direct.lastMessageAt,
          unreadCount: direct.unreadCount,
          seq: 0,
          counted: NO_MENTIONS,
        });
      }
      for (const [conversationId, direct] of state.directs) {
        if (direct.seq <= action.since) continue;
        const fromSnapshot = directs.get(conversationId);
        // El mayor de los dos no cuenta dos veces un DM que el GET ya incluía.
        directs.set(conversationId, {
          ...direct,
          lastMessageAt:
            fromSnapshot && millis(fromSnapshot.lastMessageAt) > millis(direct.lastMessageAt)
              ? fromSnapshot.lastMessageAt
              : direct.lastMessageAt,
          unreadCount: Math.max(direct.unreadCount, fromSnapshot?.unreadCount ?? 0),
        });
      }
      return { ...state, entries, directs };
    }

    case 'activity': {
      const { event, context } = action;
      // Un mensaje propio deja el canal leído hasta ese mensaje (el backend ya
      // avanzó el señalador del autor): no es "sin leer" y además baja lo anterior.
      if (event.authorId === context.currentUserId) {
        return raiseChannelMark(state, event.channelId, millis(event.lastMessageAt));
      }
      // El canal abierto con la pestaña visible lo marca leído la vista (ack).
      if (event.channelId === context.activeChannelId && context.isVisible) return state;
      if (!isAfterWatermark(state, event.channelId, event.lastMessageAt)) return state;
      const existing = state.entries.get(event.channelId);
      if (existing && millis(existing.lastMessageAt) >= millis(event.lastMessageAt)) return state;

      const seq = state.seq + 1;
      const entries = new Map(state.entries);
      entries.set(event.channelId, {
        serverId: event.serverId,
        lastMessageId: event.lastMessageId,
        lastMessageAt: event.lastMessageAt,
        // Un mensaje nuevo no cambia las menciones: esas llegan por mention.received.
        mentionCount: existing?.mentionCount ?? 0,
        seq,
        countedMentions: existing?.countedMentions ?? NO_MENTIONS,
      });
      return { ...state, entries, seq };
    }

    case 'mentionReceived': {
      const { event, context } = action;
      // El backend nunca se lo manda al autor; se defiende igual.
      if (event.authorId === context.currentUserId) return state;
      // Canal abierto y visible: la vista hace el ack y read_state.updated fija el valor.
      if (event.channelId === context.activeChannelId && context.isVisible) return state;
      // Ya leída: createdAt <= lastReadAt conocido del canal (read_state.updated o
      // ack local) o <= readAllAt. Cubre el aviso que llega tarde, después del
      // read_state.updated cuyo punto de lectura ya la incluía.
      if (!isAfterWatermark(state, event.channelId, event.createdAt)) return state;
      const existing = state.entries.get(event.channelId);
      if (existing?.countedMentions.has(event.messageId)) return state;

      const seq = state.seq + 1;
      const newer = !existing || millis(event.createdAt) > millis(existing.lastMessageAt);
      const entries = new Map(state.entries);
      entries.set(event.channelId, {
        // Si el canal no estaba sin leer, la mención lo marca.
        serverId: existing?.serverId ?? event.serverId,
        lastMessageId: newer ? event.messageId : existing.lastMessageId,
        lastMessageAt: newer ? event.createdAt : existing.lastMessageAt,
        mentionCount: (existing?.mentionCount ?? 0) + 1,
        seq,
        countedMentions: new Set(existing?.countedMentions).add(event.messageId),
      });
      return { ...state, entries, seq };
    }

    case 'readStateUpdated': {
      const { event } = action;
      if ('readAllAt' in event) {
        // Todo leído: lo que siga sin leer (posterior a readAllAt) queda sin
        // menciones, y los DMs quedan en 0.
        return withoutMentions(
          dropRead({
            ...state,
            readAllUpTo: maxOf(state.readAllUpTo, millis(event.readAllAt)),
            directs: new Map(),
          }),
        );
      }
      const marked = raiseChannelMark(state, event.channelId, millis(event.lastReadAt));
      // El servidor manda las menciones que siguen sin leer: ese valor manda.
      const entry = marked.entries.get(event.channelId);
      if (!entry || event.mentionCount === undefined || entry.mentionCount === event.mentionCount) {
        return marked;
      }
      const entries = new Map(marked.entries);
      entries.set(event.channelId, { ...entry, mentionCount: event.mentionCount });
      return { ...marked, entries };
    }

    case 'ack': {
      // Optimista: el canal sale ya, antes de que responda el servidor.
      const readAt = ackWatermark(state, action.channelId, action.lastMessageId);
      const entries = new Map(state.entries);
      entries.delete(action.channelId);
      const readUpTo = new Map(state.readUpTo);
      if (readAt !== undefined) readUpTo.set(action.channelId, readAt);
      return { ...state, entries, readUpTo };
    }

    case 'ackAll':
      // Optimista: sin canales sin leer no queda ninguna mención, y los DMs en 0.
      return {
        ...state,
        entries: new Map(),
        directs: new Map(),
        readAllUpTo: ackAllWatermark(state),
      };

    case 'ackFailed': {
      if (state.readUpTo.get(action.channelId) !== action.applied) return state;
      const readUpTo = new Map(state.readUpTo);
      if (action.previous === undefined) readUpTo.delete(action.channelId);
      else readUpTo.set(action.channelId, action.previous);
      return { ...state, readUpTo };
    }

    case 'ackAllFailed':
      return state.readAllUpTo === action.applied
        ? { ...state, readAllUpTo: action.previous }
        : state;

    case 'dmActivity': {
      const { event, context } = action;
      // El backend nunca se lo manda al remitente; se defiende igual.
      if (event.senderId === context.currentUserId) return state;
      // Conversación abierta y visible: la vista hace el ack y dm_read_state.updated fija el valor.
      if (event.conversationId === context.activeConversationId && context.isVisible) return state;
      // Ya leído: createdAt no es posterior al punto de lectura (o al de "todo leído").
      if (!isAfterDirectWatermark(state, event.conversationId, event.createdAt)) return state;
      const existing = state.directs.get(event.conversationId);
      if (existing?.counted.has(event.messageId)) return state;

      const seq = state.seq + 1;
      const directs = new Map(state.directs);
      directs.set(event.conversationId, {
        lastMessageAt:
          existing && millis(existing.lastMessageAt) >= millis(event.createdAt)
            ? existing.lastMessageAt
            : event.createdAt,
        unreadCount: (existing?.unreadCount ?? 0) + 1,
        seq,
        counted: new Set(existing?.counted).add(event.messageId),
      });
      return { ...state, directs, seq };
    }

    case 'dmReadStateUpdated': {
      const { event } = action;
      const directReadUpTo = new Map(state.directReadUpTo);
      directReadUpTo.set(
        event.conversationId,
        maxOf(state.directReadUpTo.get(event.conversationId), millis(event.lastReadAt)),
      );
      // El servidor manda los DMs que siguen sin leer: ese valor manda.
      const directs = new Map(state.directs);
      const existing = state.directs.get(event.conversationId);
      if (event.unreadCount > 0) {
        directs.set(event.conversationId, {
          lastMessageAt: existing?.lastMessageAt ?? event.lastReadAt,
          unreadCount: event.unreadCount,
          seq: existing?.seq ?? 0,
          counted: existing?.counted ?? NO_MENTIONS,
        });
      } else {
        directs.delete(event.conversationId);
      }
      return { ...state, directs, directReadUpTo };
    }

    case 'ackDirect': {
      // Reading an older visible MD must not hide newer unseen messages.
      const readAt = ackDirectWatermark(state, action.conversationId, action.lastMessageId);
      const directs = new Map(state.directs);
      const latest = directs.get(action.conversationId);
      if (!latest || (readAt !== undefined && millis(latest.lastMessageAt) <= readAt)) {
        directs.delete(action.conversationId);
      }
      const directReadUpTo = new Map(state.directReadUpTo);
      if (readAt !== undefined) directReadUpTo.set(action.conversationId, readAt);
      return { ...state, directs, directReadUpTo };
    }

    case 'ackDirectFailed': {
      if (state.directReadUpTo.get(action.conversationId) !== action.applied) return state;
      const directReadUpTo = new Map(state.directReadUpTo);
      if (action.previous === undefined) directReadUpTo.delete(action.conversationId);
      else directReadUpTo.set(action.conversationId, action.previous);
      return { ...state, directReadUpTo };
    }

    case 'serverRemoved': {
      const entries = new Map<string, TrackedEntry>();
      for (const [channelId, entry] of state.entries) {
        if (entry.serverId !== action.serverId) entries.set(channelId, entry);
      }
      return entries.size === state.entries.size ? state : { ...state, entries };
    }
  }
}

// --- Selectores. El canal abierto nunca se muestra como sin leer. ---

export function isUnread(state: UnreadState, channelId: string, activeChannelId: string | null) {
  return channelId !== activeChannelId && state.entries.has(channelId);
}

export function unreadServerIds(state: UnreadState, activeChannelId: string | null): Set<string> {
  const ids = new Set<string>();
  for (const [channelId, entry] of state.entries) {
    if (channelId !== activeChannelId) ids.add(entry.serverId);
  }
  return ids;
}

/** Agrupado por servidor; servidores y canales del más reciente al más viejo. */
export function groupUnread(state: UnreadState, activeChannelId: string | null): UnreadServer[] {
  const byServer = new Map<string, UnreadServer>();
  const sorted = [...state.entries]
    .filter(([channelId]) => channelId !== activeChannelId)
    .sort(([, a], [, b]) => millis(b.lastMessageAt) - millis(a.lastMessageAt));
  for (const [channelId, { serverId, lastMessageId, lastMessageAt, mentionCount }] of sorted) {
    let server = byServer.get(serverId);
    if (!server) {
      server = { serverId, channels: [] };
      byServer.set(serverId, server);
    }
    server.channels.push({ channelId, lastMessageId, lastMessageAt, mentionCount });
  }
  return [...byServer.values()];
}

/** Menciones sin leer de un canal (0 para el canal abierto). */
export function channelMentionCount(
  state: UnreadState,
  channelId: string,
  activeChannelId: string | null,
): number {
  if (channelId === activeChannelId) return 0;
  return state.entries.get(channelId)?.mentionCount ?? 0;
}

/** Total de menciones sin leer por servidor: la suma de sus canales (sin el abierto). */
export function serverMentionCounts(
  state: UnreadState,
  activeChannelId: string | null,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const [channelId, entry] of state.entries) {
    if (channelId === activeChannelId || entry.mentionCount === 0) continue;
    totals.set(entry.serverId, (totals.get(entry.serverId) ?? 0) + entry.mentionCount);
  }
  return totals;
}

// --- DMs. La conversación abierta nunca se muestra como sin leer. ---

/** DMs sin leer de una conversación (0 para la abierta). */
export function directUnreadCount(
  state: UnreadState,
  conversationId: string,
  activeConversationId: string | null,
): number {
  if (conversationId === activeConversationId) return 0;
  return state.directs.get(conversationId)?.unreadCount ?? 0;
}

/** Total de DMs sin leer, sin la conversación abierta. */
export function totalDirectUnread(state: UnreadState, activeConversationId: string | null): number {
  let total = 0;
  for (const [conversationId, direct] of state.directs) {
    if (conversationId !== activeConversationId) total += direct.unreadCount;
  }
  return total;
}

/** Conversaciones con DMs sin leer, de la más reciente a la más vieja, sin la abierta. */
export function unreadDirects(
  state: UnreadState,
  activeConversationId: string | null,
): UnreadDirect[] {
  return [...state.directs]
    .filter(([conversationId]) => conversationId !== activeConversationId)
    .sort(([, a], [, b]) => millis(b.lastMessageAt) - millis(a.lastMessageAt))
    .map(([conversationId, { lastMessageAt, unreadCount }]) => ({
      conversationId,
      lastMessageAt,
      unreadCount,
    }));
}
