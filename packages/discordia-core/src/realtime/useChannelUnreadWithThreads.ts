import { useEffect, useMemo, useState } from 'react';

import { serversApi } from '../api/servers';
import { getThreadCached, peekThread } from '../notifications/channelPlaces';
import type { Channel } from '../types/server';
import { useUnread } from './useUnread';

export interface UnreadSummary {
  unread: boolean;
  mentions: number;
}

/** El indicador de un canal: lo suyo más lo de sus hilos, y lo de sus hilos aparte. */
export interface ChannelUnreadWithThreads extends UnreadSummary {
  /**
   * Solo lo de sus hilos. Con el canal abierto lo suyo no se muestra (se está
   * leyendo), pero lo de sus hilos sí: es la única pista de que hay algo ahí.
   */
  threads: UnreadSummary;
}

type ThreadsApi = Pick<typeof serversApi, 'getThread'>;

/**
 * No leídos de cada canal de un servidor sumando los de sus hilos, como Discord.
 * Los hilos tienen su propia entrada en UnreadProvider (por id) y no están en la
 * lista de canales: los ids sin leer de este servidor que no están en `channels`
 * se resuelven con getThreadCached (la caché compartida), así que hay un pedido por
 * hilo con no leídos, una vez por sesión, nunca por render. Un id que no es un hilo
 * (4xx) se ignora. Se actualiza en vivo con UnreadProvider; un hilo abierto (canal
 * activo) o leído deja de sumar.
 */
export function useChannelUnreadWithThreads(
  serverId: string | undefined,
  channels: readonly Channel[],
  { api = serversApi }: { api?: ThreadsApi } = {},
): (channelId: string) => ChannelUnreadWithThreads {
  const { unreadByServer, isChannelUnread, channelMentionCount } = useUnread();
  // Padre de cada hilo ya resuelto por este hook (null: no es un hilo).
  const [parents, setParents] = useState<Record<string, string | null>>({});

  // Entradas sin leer de este servidor que no son canales de la lista: candidatas a hilo.
  const candidates = useMemo(() => {
    const known = new Set(channels.map((channel) => channel.id));
    const server = unreadByServer.find((entry) => entry.serverId === serverId);
    return (server?.channels ?? []).filter((entry) => !known.has(entry.channelId));
  }, [channels, serverId, unreadByServer]);

  const parentOf = (threadId: string): string | null | undefined => {
    if (threadId in parents) return parents[threadId];
    const known = peekThread(threadId);
    if (known === undefined) return undefined;
    return known?.parentChannelId ?? null;
  };

  const toResolve = candidates
    .map((entry) => entry.channelId)
    .filter((threadId) => !(threadId in parents) && peekThread(threadId) === undefined)
    .sort()
    .join(',');

  useEffect(() => {
    if (!serverId || !toResolve) return;
    let active = true;
    for (const threadId of toResolve.split(',')) {
      void getThreadCached(serverId, threadId, { api }).then((thread) => {
        // Un error de red no se guarda: se vuelve a intentar con el próximo cambio.
        if (!active || peekThread(threadId) === undefined) return;
        setParents((current) => ({ ...current, [threadId]: thread?.parentChannelId ?? null }));
      });
    }
    return () => {
      active = false;
    };
  }, [api, serverId, toResolve]);

  return (channelId) => {
    const threads: UnreadSummary = { unread: false, mentions: 0 };
    for (const entry of candidates) {
      if (parentOf(entry.channelId) !== channelId) continue;
      threads.unread = true;
      threads.mentions += entry.mentionCount;
    }
    return {
      unread: isChannelUnread(channelId) || threads.unread,
      mentions: channelMentionCount(channelId) + threads.mentions,
      threads,
    };
  };
}
