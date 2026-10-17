import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';

import { getNotificationsSocketPath, getNotificationsSocketUrl } from '../api/notificationsClient';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';

/** Aviso `mention.received` de discordia-notifications (ver docs/contracts/socket-events.md). */
export interface MentionNotification {
  serverId: string;
  channelId: string;
  messageId: string;
  authorId: string;
  /** Momento en que el cliente lo recibió (ISO 8601). */
  receivedAt: string;
}

export interface UseMentionNotificationsResult {
  /** Avisos activos (sin descartar), del más viejo al más nuevo. */
  mentions: MentionNotification[];
  dismiss: (messageId: string) => void;
  dismissAll: () => void;
}

/** Tope de avisos en memoria para no crecer sin límite si nadie los descarta. */
const MAX_BUFFERED_MENTIONS = 20;

const isMentionPayload = (payload: unknown): payload is Omit<MentionNotification, 'receivedAt'> => {
  if (payload === null || typeof payload !== 'object') return false;
  const candidate = payload as Record<string, unknown>;
  return (
    typeof candidate.serverId === 'string' &&
    typeof candidate.channelId === 'string' &&
    typeof candidate.messageId === 'string' &&
    typeof candidate.authorId === 'string'
  );
};

/**
 * Conecta al socket de discordia-notifications y junta los avisos de mención.
 * Entrega at-most-once: el respaldo persistido es la tabla `mentions` (futuro
 * centro de notificaciones). El resaltado del mensaje en el canal lo da
 * `message.created` de messaging, no este evento.
 */
export function useMentionNotifications(): UseMentionNotificationsResult {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const [mentions, setMentions] = useState<MentionNotification[]>([]);

  const dismiss = useCallback((messageId: string) => {
    setMentions((current) => current.filter((mention) => mention.messageId !== messageId));
  }, []);
  const dismissAll = useCallback(() => setMentions([]), []);

  useEffect(() => {
    if (!userId || !accessToken) return;

    const socket = io(getNotificationsSocketUrl(), {
      path: getNotificationsSocketPath(),
      auth: { token: accessToken },
      ...getDiscordiaConfig().socketOptions,
    });

    const handleMention = (payload: unknown) => {
      if (!isMentionPayload(payload)) return;
      // El backend ya excluye la auto-mención; se defiende igual.
      if (payload.authorId === userId) return;
      setMentions((current) => {
        if (current.some((mention) => mention.messageId === payload.messageId)) return current;
        const next = [...current, { ...payload, receivedAt: new Date().toISOString() }];
        return next.slice(-MAX_BUFFERED_MENTIONS);
      });
    };

    socket.on('mention.received', handleMention);

    return () => {
      socket.off('mention.received', handleMention);
      socket.disconnect();
    };
  }, [userId, accessToken]);

  return { mentions, dismiss, dismissAll };
}
