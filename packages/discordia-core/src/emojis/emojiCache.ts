import { useEffect, useState } from 'react';

import { serversApi } from '../api/servers';
import type { ResolvedEmoji, ServerEmoji, ServerEmojiList } from '../types/server';

/**
 * Caché de emojis personalizados, compartida por web y mobile.
 *
 * - Por id (`ResolvedEmoji`): para dibujar mensajes y reacciones. Nombre, imagen
 *   y servidor no cambian nunca, así que se guarda para siempre; los eliminados
 *   también (el contenido histórico se sigue viendo, CA3).
 * - Por servidor (`ServerEmojiList`): para el selector y el panel de gestión,
 *   con un vencimiento corto porque otro administrador puede cargar o eliminar.
 */

const LIST_TTL_MS = 60_000;
const BATCH_DELAY_MS = 20;
const MAX_IDS_PER_REQUEST = 100;

const byId = new Map<string, ResolvedEmoji | null>();
const lists = new Map<string, { value: ServerEmojiList; at: number }>();
const listRequests = new Map<string, Promise<ServerEmojiList>>();
const listeners = new Set<() => void>();
let pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

const notify = () => listeners.forEach((listener) => listener());

const remember = (emoji: ServerEmoji | ResolvedEmoji, available = true) => {
  byId.set(emoji.id, {
    id: emoji.id,
    serverId: emoji.serverId,
    name: emoji.name,
    url: emoji.url,
    animated: emoji.animated,
    available: 'available' in emoji ? emoji.available : available,
  });
};

const flush = async () => {
  timer = null;
  const ids = [...pending];
  pending = new Set();
  for (let start = 0; start < ids.length; start += MAX_IDS_PER_REQUEST) {
    const chunk = ids.slice(start, start + MAX_IDS_PER_REQUEST);
    try {
      const { emojis } = await serversApi.resolveEmojis(chunk);
      emojis.forEach((emoji) => remember(emoji));
      // Los que no vinieron no existen: se dibujan como `:nombre:`.
      chunk.forEach((id) => {
        if (!byId.has(id)) byId.set(id, null);
      });
    } catch {
      // Sin red: se reintenta la próxima vez que alguien los pida.
    }
  }
  notify();
};

/** Lo que se sabe de un emoji: objeto, null (no existe) o undefined (todavía no se sabe). */
export const getCachedEmoji = (id: string): ResolvedEmoji | null | undefined => byId.get(id);

/** Pide (en lote) los ids que todavía no se conocen. */
export const requestEmojis = (ids: readonly string[]): void => {
  let added = false;
  for (const id of ids) {
    if (!byId.has(id) && !pending.has(id)) {
      pending.add(id);
      added = true;
    }
  }
  if (added && timer === null) timer = setTimeout(() => void flush(), BATCH_DELAY_MS);
};

/** Emojis activos de un servidor, con caché corta. `force` ignora la caché. */
export const loadServerEmojis = (serverId: string, force = false): Promise<ServerEmojiList> => {
  const cached = lists.get(serverId);
  if (!force && cached && Date.now() - cached.at < LIST_TTL_MS)
    return Promise.resolve(cached.value);
  const inFlight = listRequests.get(serverId);
  if (!force && inFlight) return inFlight;
  // Promise.resolve().then: sin sesión getAuthHeaders tira sincrónico y tiene que
  // llegar como rechazo al .catch del que llama.
  const request = Promise.resolve()
    .then(() => serversApi.listEmojis(serverId))
    .then((value) => {
      lists.set(serverId, { value, at: Date.now() });
      value.emojis.forEach((emoji) => remember(emoji));
      notify();
      return value;
    })
    .finally(() => listRequests.delete(serverId));
  listRequests.set(serverId, request);
  return request;
};

export const getCachedServerEmojis = (serverId: string): ServerEmojiList | undefined =>
  lists.get(serverId)?.value;

/** Después de cargar uno: lo suma a la lista del servidor sin volver a pedirla. */
export const rememberCreatedEmoji = (emoji: ServerEmoji): void => {
  remember(emoji);
  const cached = lists.get(emoji.serverId);
  if (cached) {
    lists.set(emoji.serverId, {
      value: { ...cached.value, emojis: [...cached.value.emojis, emoji] },
      at: cached.at,
    });
  }
  notify();
};

/** Después de eliminar uno: sale de la lista pero se sigue dibujando en lo ya enviado. */
export const forgetDeletedEmoji = (serverId: string, emojiId: string): void => {
  const known = byId.get(emojiId);
  if (known) byId.set(emojiId, { ...known, available: false });
  const cached = lists.get(serverId);
  if (cached) {
    lists.set(serverId, {
      value: {
        ...cached.value,
        emojis: cached.value.emojis.filter((emoji) => emoji.id !== emojiId),
      },
      at: cached.at,
    });
  }
  notify();
};

/** Para tests. */
export const resetEmojiCache = (): void => {
  byId.clear();
  lists.clear();
  listRequests.clear();
  pending = new Set();
  if (timer) clearTimeout(timer);
  timer = null;
};

export const subscribeEmojiCache = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Re-renderiza cuando cambia algo de la caché. */
const useEmojiCacheVersion = (): number => {
  const [version, setVersion] = useState(0);
  useEffect(() => subscribeEmojiCache(() => setVersion((value) => value + 1)), []);
  return version;
};

/**
 * Emojis por id para dibujar un mensaje o sus reacciones. Los que faltan se
 * piden en lote; mientras tanto (o si no existen) vienen como undefined/null.
 */
export const useResolvedEmojis = (
  ids: readonly string[],
): Readonly<Record<string, ResolvedEmoji | null | undefined>> => {
  useEmojiCacheVersion();
  const key = ids.join(',');
  useEffect(() => {
    if (key) requestEmojis(key.split(','));
  }, [key]);
  return Object.fromEntries(ids.map((id) => [id, byId.get(id)]));
};

/**
 * Emojis activos de varios servidores (el selector muestra los de todos los
 * servidores del usuario). Un servidor que falla simplemente no aparece.
 */
export const useServerEmojiLists = (serverIds: readonly string[]): ServerEmojiList[] => {
  useEmojiCacheVersion();
  const key = serverIds.join(',');
  useEffect(() => {
    if (!key) return;
    key.split(',').forEach((serverId) => {
      loadServerEmojis(serverId).catch(() => undefined);
    });
  }, [key]);
  return serverIds
    .map((serverId) => lists.get(serverId)?.value)
    .filter((list): list is ServerEmojiList => list !== undefined);
};
