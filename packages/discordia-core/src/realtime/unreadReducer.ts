import { timeuuidToMillis } from './timeuuid';
import type {
  ChannelActivityEvent,
  ReadStateUpdatedEvent,
  UnreadEntry,
  UnreadServer,
} from '../types/readState';

/**
 * Estado de no leídos. Además de los canales sin leer guarda hasta dónde se
 * leyó cada canal (`readUpTo`) y todo (`readAllUpTo`), en milisegundos de
 * timestamps del servidor (nunca del reloj del cliente). Esas marcas son las
 * que impiden que un GET que salió antes de un ack vuelva a marcar el canal:
 * solo cuenta como sin leer lo que es posterior a la marca.
 */
export interface UnreadState {
  entries: ReadonlyMap<string, TrackedEntry>;
  readUpTo: ReadonlyMap<string, number>;
  readAllUpTo: number | null;
  /** Contador de cambios hechos por eventos del socket (ver `snapshot`). */
  seq: number;
}

interface TrackedEntry extends UnreadEntry {
  /** `seq` del evento que dejó esta entrada; 0 si vino de un GET. */
  seq: number;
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
  | { type: 'snapshot'; servers: UnreadServer[]; since: number }
  | { type: 'activity'; event: ChannelActivityEvent; context: ActivityContext }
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
  | { type: 'serverRemoved'; serverId: string };

export const initialUnreadState: UnreadState = {
  entries: new Map(),
  readUpTo: new Map(),
  readAllUpTo: null,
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

const raiseChannelMark = (state: UnreadState, channelId: string, readAt: number): UnreadState => {
  const readUpTo = new Map(state.readUpTo);
  readUpTo.set(channelId, maxOf(state.readUpTo.get(channelId), readAt));
  return dropRead({ ...state, readUpTo });
};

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
            seq: 0,
          });
        }
      }
      for (const [channelId, entry] of state.entries) {
        if (entry.seq <= action.since) continue;
        const fromSnapshot = entries.get(channelId);
        if (!fromSnapshot || millis(entry.lastMessageAt) > millis(fromSnapshot.lastMessageAt)) {
          entries.set(channelId, entry);
        }
      }
      return { ...state, entries };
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
        seq,
      });
      return { ...state, entries, seq };
    }

    case 'readStateUpdated': {
      const { event } = action;
      if ('readAllAt' in event) {
        return dropRead({
          ...state,
          readAllUpTo: maxOf(state.readAllUpTo, millis(event.readAllAt)),
        });
      }
      return raiseChannelMark(state, event.channelId, millis(event.lastReadAt));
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
      return { ...state, entries: new Map(), readAllUpTo: ackAllWatermark(state) };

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
  for (const [channelId, { serverId, lastMessageId, lastMessageAt }] of sorted) {
    let server = byServer.get(serverId);
    if (!server) {
      server = { serverId, channels: [] };
      byServer.set(serverId, server);
    }
    server.channels.push({ channelId, lastMessageId, lastMessageAt });
  }
  return [...byServer.values()];
}
