import { useCallback, useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import { notifyChannelAccessChanged } from './channelAccessChanges';
import { isTimeoutActive } from './memberTimeout';
import { serverCacheKey, serverCacheScope } from './serverCacheScope';

/**
 * "Mi aislamiento en este servidor". Un store por usuario y servidor, compartido por
 * todos los componentes que lo usan (input de mensajes, voz): un solo fetch y un
 * solo timer aunque haya varios suscriptos.
 *
 * - Se carga al montar el primer suscriptor (GET /servers/{id}/members/me/timeout).
 * - Se recarga con member.timeout.changed del propio usuario (UnreadProvider llama a
 *   refreshMyMemberTimeout) y con el 403 member_timed_out de messaging
 *   (reportMemberTimedOut).
 * - Mientras hay suscriptores y un aislamiento vigente, programa un timer al `until`
 *   (+1 s de margen) que recarga el estado y los permisos de canales: CA2 sin
 *   intervención manual. El estado lo decide servers, nunca el reloj local.
 */

export interface MyMemberTimeoutState {
  /** Fin del aislamiento según servers (ISO 8601), o null. */
  timedOutUntil: string | null;
  isLoading: boolean;
  error: string | null;
}

export interface UseMyMemberTimeoutResult extends MyMemberTimeoutState {
  /** true si timedOutUntil sigue en el futuro. */
  isTimedOut: boolean;
  reload: () => Promise<void>;
}

/** Margen sobre `until` antes de volver a preguntar: evita llegar justo antes del vencimiento. */
export const MEMBER_TIMEOUT_EXPIRY_MARGIN_MS = 1000;
/** setTimeout no admite más de 2^31-1 ms (~24,8 días); más allá se reprograma por tramos. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

interface Entry {
  serverId: string;
  state: MyMemberTimeoutState;
  loaded: boolean;
  revision: number;
  subscribers: number;
  timer?: ReturnType<typeof setTimeout>;
}

const EMPTY: MyMemberTimeoutState = { timedOutUntil: null, isLoading: false, error: null };
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const entryFor = (serverId: string): Entry => {
  const key = serverCacheKey(serverId);
  let entry = entries.get(key);
  if (!entry) {
    entry = { serverId, state: EMPTY, loaded: false, revision: 0, subscribers: 0 };
    entries.set(key, entry);
  }
  return entry;
};

const clearTimer = (entry: Entry) => {
  if (entry.timer !== undefined) clearTimeout(entry.timer);
  entry.timer = undefined;
};

/** Programa (o reprograma) el timer de vencimiento según el estado vigente. */
const schedule = (entry: Entry) => {
  clearTimer(entry);
  const until = entry.state.timedOutUntil;
  if (entry.subscribers === 0 || !until || !isTimeoutActive(until)) return;
  const delay = Date.parse(until) - Date.now() + MEMBER_TIMEOUT_EXPIRY_MARGIN_MS;
  if (delay > MAX_TIMER_DELAY_MS) {
    // Acotado: se vuelve a evaluar cuando se cumpla el tramo máximo.
    entry.timer = setTimeout(() => schedule(entry), MAX_TIMER_DELAY_MS);
    return;
  }
  entry.timer = setTimeout(
    () => {
      entry.timer = undefined;
      void refreshMyMemberTimeout(entry.serverId);
    },
    Math.max(0, delay),
  );
};

const setState = (entry: Entry, state: MyMemberTimeoutState) => {
  entry.state = state;
  schedule(entry);
  notify();
};

const load = async (entry: Entry): Promise<void> => {
  const revision = ++entry.revision;
  entry.loaded = true;
  setState(entry, { ...entry.state, isLoading: true, error: null });
  try {
    const { timedOutUntil } = await serversApi.getMyMemberTimeout(entry.serverId);
    if (revision !== entry.revision) return;
    setState(entry, { timedOutUntil, isLoading: false, error: null });
  } catch (error) {
    if (revision !== entry.revision) return;
    setState(entry, {
      ...entry.state,
      isLoading: false,
      error: getUserErrorMessage(error, 'No se pudo comprobar si estás aislado.'),
    });
  }
};

/** Vuelve a pedir el estado a servers (si alguien lo usa) y recarga los permisos de canales. */
export async function refreshMyMemberTimeout(serverId: string): Promise<void> {
  const entry = entries.get(serverCacheKey(serverId));
  notifyChannelAccessChanged(serverId);
  if (entry?.loaded) await load(entry);
}

/**
 * El 403 member_timed_out de messaging trae el `until` vigente: se aplica ya (sin
 * esperar el GET) y se recargan los permisos de canales.
 */
export function reportMemberTimedOut(serverId: string, until: string): void {
  const entry = entryFor(serverId);
  entry.loaded = true;
  entry.revision++; // descarta un GET en vuelo con un estado anterior
  setState(entry, { timedOutUntil: until, isLoading: false, error: null });
  notifyChannelAccessChanged(serverId);
}

/** Al cerrar sesión: limpia estados y timers. */
export function clearMyMemberTimeoutCache(): void {
  for (const entry of entries.values()) clearTimer(entry);
  entries.clear();
  notify();
}

export function useMyMemberTimeout(serverId: string | undefined): UseMyMemberTimeoutResult {
  // Mismo actor que la clave del store (la sesión guardada): no exige AuthProvider.
  const scope = serverCacheScope();
  const userId = scope === 'anonymous' ? null : scope;
  const [, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((version) => version + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!serverId || !userId) return;
    const entry = entryFor(serverId);
    entry.subscribers++;
    if (!entry.loaded) void load(entry);
    else schedule(entry);
    return () => {
      entry.subscribers--;
      if (entry.subscribers === 0) clearTimer(entry);
    };
  }, [serverId, userId]);

  const reload = useCallback(async () => {
    if (serverId) await load(entryFor(serverId));
  }, [serverId]);

  const state =
    serverId && userId ? (entries.get(serverCacheKey(serverId))?.state ?? EMPTY) : EMPTY;
  return { ...state, isTimedOut: isTimeoutActive(state.timedOutUntil), reload };
}
