import { useEffect, useMemo, useState } from 'react';

import { directMessagesApi } from '../api/directMessages';
import { serversApi } from '../api/servers';
import { getUserErrorMessage } from '../api/userError';
import { useAuth } from '../auth/useAuth';
import { useFriends } from '../friends/FriendsProvider';
import type { DirectConversation } from '../types/direct';
import type { ServerSummary, VisibleChannel } from '../types/server';
import { useUserProfiles } from '../users/useUserProfiles';
import type { ForwardTarget } from './forward';

interface ServerChannels {
  server: ServerSummary;
  channels: VisibleChannel[];
}

/**
 * Canales donde el usuario puede escribir: texto, el chat de los de voz o hilos sin
 * archivar, con VIEW y SEND.
 */
export const writableChannels = (channels: readonly VisibleChannel[]): VisibleChannel[] =>
  channels.filter(
    (channel) =>
      (channel.type === 'TEXT' ||
        channel.type === 'VOICE' ||
        (channel.type === 'THREAD' && !channel.archived)) &&
      channel.effectivePermissions.includes('VIEW_CHANNEL') &&
      channel.effectivePermissions.includes('SEND_MESSAGES'),
  );

/**
 * Destinos posibles para reenviar un mensaje: los chats privados recientes y los
 * amigos (por mensaje directo), y los canales de texto de cada servidor donde el
 * usuario puede escribir. Carga todo al activarse (al abrir el selector).
 */
export function useForwardTargets(enabled: boolean): {
  targets: ForwardTarget[];
  loading: boolean;
  error: string | null;
} {
  const { user } = useAuth();
  const { friends } = useFriends();
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [servers, setServers] = useState<ServerChannels[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);

    const loadServers = async (): Promise<ServerChannels[]> => {
      const list = (await serversApi.list(signal)).filter(
        (server) => (server.status ?? 'active') === 'active',
      );
      // Un servidor cuyos canales no cargan no impide reenviar a los demás.
      const loaded = await Promise.all(
        list.map(async (server) => {
          try {
            return {
              server,
              channels: writableChannels(await serversApi.listChannels(server.id, signal)),
            };
          } catch {
            return { server, channels: [] };
          }
        }),
      );
      return loaded.filter((entry) => entry.channels.length > 0);
    };

    Promise.allSettled([directMessagesApi.list(undefined, signal), loadServers()])
      .then(([directs, channels]) => {
        if (signal.aborted) return;
        setConversations(directs.status === 'fulfilled' ? directs.value.items : []);
        setServers(channels.status === 'fulfilled' ? channels.value : []);
        if (directs.status === 'rejected' && channels.status === 'rejected') {
          setError(getUserErrorMessage(channels.reason, 'No se pudieron cargar los destinos.'));
        }
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled]);

  const peerIds = useMemo(
    () =>
      conversations
        .map((conversation) => conversation.participantIds.find((id) => id !== user?.id))
        .filter((id): id is string => Boolean(id)),
    [conversations, user?.id],
  );
  const profiles = useUserProfiles(peerIds);

  const targets = useMemo(() => {
    const direct = new Map<string, ForwardTarget>();
    // Primero los chats recientes (en orden), después los amigos sin chat.
    for (const peerId of peerIds) {
      const profile = profiles[peerId];
      if (profile?.is_bot) continue;
      direct.set(peerId, {
        kind: 'dm',
        recipientId: peerId,
        name: profile?.name ?? 'Usuario',
        avatarUrl: profile?.avatar_url ?? null,
      });
    }
    for (const { user: friend } of friends) {
      if (direct.has(friend.id) || friend.id === user?.id) continue;
      direct.set(friend.id, {
        kind: 'dm',
        recipientId: friend.id,
        name: friend.name,
        avatarUrl: friend.avatar_url,
      });
    }
    const channels: ForwardTarget[] = servers.flatMap(({ server, channels: list }) =>
      list.map((channel) => ({
        kind: 'channel' as const,
        channelId: channel.id,
        channelName: channel.name,
        serverId: server.id,
        serverName: server.name,
        serverIconUrl: server.iconUrl,
        isThread: channel.type === 'THREAD',
      })),
    );
    return [...direct.values(), ...channels];
  }, [peerIds, profiles, friends, servers, user?.id]);

  return { targets, loading, error };
}
