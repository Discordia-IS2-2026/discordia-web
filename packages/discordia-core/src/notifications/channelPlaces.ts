import { useEffect, useMemo, useState } from 'react';

import { ApiError } from '../api/client';
import { serversApi } from '../api/servers';
import type { Channel, ThreadChannel } from '../types/server';

/**
 * Dónde pasó una notificación de servidor (mención o mensaje), para mostrarla y
 * navegar. Las notificaciones solo traen el id del canal, y en un hilo es el id
 * del hilo, que no está en listChannels: se resuelve con getThread.
 * - `channel`: un canal de la lista del servidor.
 * - `thread`: un hilo, con su nombre y su canal padre.
 * - `unknown-thread`: no está en la lista y getThread falló o el hilo ya no existe.
 * undefined (en el lookup): todavía cargando, o no se pudo cargar la lista.
 */
export type ChannelPlace =
  | { kind: 'channel'; channelName: string }
  | { kind: 'thread'; threadName: string; parentChannelId: string; parentName: string | null }
  | { kind: 'unknown-thread' };

export interface ChannelRef {
  serverId: string;
  channelId: string;
}

interface ServerList {
  /** null: no se pudo cargar (sin lista no se sabe si es un hilo). */
  channels: Channel[] | null;
  /** Ids desconocidos para los que ya se pidió esta lista. */
  checked: string[];
}

type ThreadsApi = Pick<typeof serversApi, 'getThread'>;
type ChannelsApi = Pick<typeof serversApi, 'getThread' | 'listChannels'>;

/** 4xx: el hilo no existe, no es un hilo o no hay acceso. Se recuerda; lo demás se reintenta. */
const isPermanent = (error: unknown) =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

const threadCache = new Map<string, Promise<ThreadChannel | null>>();

/**
 * getThread con caché por id, compartida por toda la app (web y mobile): cada hilo
 * se pide una vez. null si no es un hilo, ya no existe o no hay acceso. Un error de
 * red también da null, pero no queda en la caché. `refresh` vuelve a pedirlo (al
 * navegar, para abrir el hilo con sus datos al día).
 */
export function getThreadCached(
  serverId: string,
  threadId: string,
  { refresh = false, api = serversApi }: { refresh?: boolean; api?: ThreadsApi } = {},
): Promise<ThreadChannel | null> {
  const key = threadId.toLowerCase();
  const cached = threadCache.get(key);
  if (cached && !refresh) return cached;
  const request: Promise<ThreadChannel | null> = api.getThread(serverId, threadId).then(
    (thread) => (thread.parentChannelId ? thread : null),
    (error: unknown) => {
      if (!isPermanent(error) && threadCache.get(key) === request) threadCache.delete(key);
      return null;
    },
  );
  threadCache.set(key, request);
  return request;
}

/** Vacía la caché de hilos (tests y cambio de usuario). */
export function clearThreadCache(): void {
  threadCache.clear();
}

/**
 * Resuelve dónde está cada canal de `items`. Usa los canales ya cargados
 * (`knownChannels`), pide listChannels por servidor solo si falta alguno y, para los
 * ids que no están en la lista de su servidor, getThread (con la caché de arriba).
 */
export function useChannelPlaces(
  items: readonly ChannelRef[],
  knownChannels: readonly Channel[] = [],
  { api = serversApi }: { api?: ChannelsApi } = {},
): (channelId: string) => ChannelPlace | undefined {
  // Lista de canales de cada servidor y para qué ids se pidió: un id desconocido
  // nuevo (un canal creado después, o un hilo) la vuelve a pedir una vez.
  const [lists, setLists] = useState<Record<string, ServerList>>({});
  const [threads, setThreads] = useState<Record<string, ThreadChannel | null>>({});

  const known = useMemo(() => {
    const byId = new Map<string, Channel>();
    for (const list of Object.values(lists)) {
      for (const channel of list.channels ?? []) byId.set(channel.id, channel);
    }
    for (const channel of knownChannels) byId.set(channel.id, channel);
    return byId;
  }, [knownChannels, lists]);

  const missing = items.filter(({ channelId }) => !known.has(channelId));
  const listedFor = (serverId: string, channelId: string) =>
    lists[serverId]?.checked.includes(channelId) ?? false;
  // Un listChannels por servidor con algún canal desconocido que no se buscó todavía.
  const toList = missing.filter(({ serverId, channelId }) => !listedFor(serverId, channelId));
  const serversToLoad = [...new Set(toList.map(({ serverId }) => serverId))].sort().join(',');
  const idsToList = [...new Set(toList.map(({ channelId }) => channelId))].sort().join(',');
  // Desconocidos que no están en la lista ya cargada de su servidor: candidatos a hilo.
  const threadsToLoad = [
    ...new Set(
      missing
        .filter(
          ({ serverId, channelId }) =>
            listedFor(serverId, channelId) &&
            lists[serverId]?.channels !== null &&
            !(channelId in threads),
        )
        .map(({ serverId, channelId }) => `${serverId}:${channelId}`),
    ),
  ]
    .sort()
    .join(',');

  useEffect(() => {
    if (!serversToLoad) return;
    const controller = new AbortController();
    const ids = idsToList.split(',');
    for (const serverId of serversToLoad.split(',')) {
      const done = (channels: Channel[] | null) =>
        setLists((current) => ({
          ...current,
          [serverId]: {
            // Si falla, se conserva la lista anterior (si había).
            channels: channels ?? current[serverId]?.channels ?? null,
            checked: [...new Set([...(current[serverId]?.checked ?? []), ...ids])],
          },
        }));
      api.listChannels(serverId, controller.signal).then(done, () => {
        if (!controller.signal.aborted) done(null);
      });
    }
    return () => controller.abort();
  }, [api, serversToLoad, idsToList]);

  useEffect(() => {
    if (!threadsToLoad) return;
    let active = true;
    for (const pair of threadsToLoad.split(',')) {
      const [serverId = '', channelId = ''] = pair.split(':');
      void getThreadCached(serverId, channelId, { api }).then((thread) => {
        if (active) setThreads((current) => ({ ...current, [channelId]: thread }));
      });
    }
    return () => {
      active = false;
    };
  }, [api, threadsToLoad]);

  return (channelId) => {
    const channel = known.get(channelId);
    if (channel) return { kind: 'channel', channelName: channel.name };
    if (!(channelId in threads)) return undefined;
    const thread = threads[channelId];
    if (!thread?.parentChannelId) return { kind: 'unknown-thread' };
    return {
      kind: 'thread',
      threadName: thread.name,
      parentChannelId: thread.parentChannelId,
      parentName: known.get(thread.parentChannelId)?.name ?? null,
    };
  };
}

/**
 * Texto del lugar: "#general", "Nombre del hilo · #general" o "un hilo". Mientras
 * no se sabe, "#canal" (lo de siempre).
 */
export function formatChannelPlace(place: ChannelPlace | undefined): string {
  if (!place) return '#canal';
  if (place.kind === 'channel') return `#${place.channelName}`;
  if (place.kind === 'unknown-thread') return 'un hilo';
  return `${place.threadName} · #${place.parentName ?? 'canal'}`;
}
