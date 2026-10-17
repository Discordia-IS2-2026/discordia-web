import { useEffect, useMemo, useState } from 'react';

import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';
import { useAuth } from '@discordia/core';
import { useChannelRealtime, useUnread } from '@discordia/core';
import { useServerMembers } from '@discordia/core';
import { useUserProfiles } from '@discordia/core';
import type { Channel, MentionCandidate } from '@discordia/core';

/** Espera antes de marcar leído, para no mandar un ack por cada mensaje de una ráfaga. */
export const ACK_DEBOUNCE_MS = 500;

const isDocumentVisible = () => document.visibilityState === 'visible';

function useDocumentVisible(): boolean {
  const [isVisible, setIsVisible] = useState(isDocumentVisible);

  useEffect(() => {
    const update = () => setIsVisible(isDocumentVisible());
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  return isVisible;
}

interface ChannelViewProps {
  channelId: string;
  channel?: Channel;
  serverId?: string;
}

export function ChannelView({ channelId, channel, serverId }: ChannelViewProps) {
  const { user } = useAuth();
  const conversation = useChannelRealtime(channelId);
  const currentUserId = user?.id ?? null;
  const { markChannelRead, setActiveChannel } = useUnread();
  const isVisible = useDocumentVisible();
  const { lastMessageId } = conversation;

  // Mientras está abierto, el canal no se muestra como sin leer y su actividad
  // en vivo no lo marca: lo marca leído el ack de abajo.
  useEffect(() => {
    setActiveChannel(channelId);
    return () => setActiveChannel(null);
  }, [channelId, setActiveChannel]);

  // Ack con el messageId del último mensaje cargado (nunca el reloj del
  // cliente), al abrir y cada vez que cambia, solo con la pestaña visible.
  useEffect(() => {
    if (!lastMessageId || !isVisible) return;
    const timer = setTimeout(() => markChannelRead(channelId, lastMessageId), ACK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [channelId, lastMessageId, isVisible, markChannelRead]);

  const title = channel ? `#${channel.name}` : 'Canal';
  const isReadOnly = channel?.type === 'VOICE';

  // Miembros del servidor para el autocompletado de menciones (`@`). La caché del
  // hook evita repetir el fetch al cambiar de canal dentro del mismo servidor.
  const resolvedServerId = serverId ?? channel?.serverId;
  const { members } = useServerMembers(resolvedServerId);
  const memberIds = useMemo(() => members.map((member) => member.userId), [members]);
  const profiles = useUserProfiles(memberIds);
  const mentionCandidates = useMemo<MentionCandidate[]>(
    () =>
      members.map((member) => ({
        userId: member.userId,
        name: profiles[member.userId]?.name ?? member.userId.slice(0, 8),
        avatarUrl: profiles[member.userId]?.avatar_url ?? null,
      })),
    [members, profiles],
  );

  return (
    <div className="message-view">
      <header className="message-view-header">
        <div className="channel-heading">
          <strong>{title}</strong>
          {channel?.topic && <span className="channel-topic">{channel.topic}</span>}
        </div>
        <span
          className={`message-view-status${conversation.isConnected ? ' online' : ''}`}
          title={conversation.connectionError ?? undefined}
        >
          <span className="status-dot" aria-hidden="true" />
          {conversation.isConnected ? 'En vivo' : 'Sin conexión'}
        </span>
      </header>

      {!conversation.isConnected && (
        <div className="connection-banner" role="status">
          <span className="spinner" aria-hidden="true" />
          {conversation.connectionError
            ? `Sin conexión en vivo: ${conversation.connectionError}`
            : 'Reconectando el canal en vivo…'}
        </div>
      )}

      <MessageList conversation={conversation} currentUserId={currentUserId} />

      <MessageComposer
        channelName={channel?.name}
        disabled={isReadOnly}
        mentionCandidates={mentionCandidates}
        onSend={conversation.send}
      />
    </div>
  );
}
