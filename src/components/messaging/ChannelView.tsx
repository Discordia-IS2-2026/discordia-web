import { useEffect, useMemo, useState } from 'react';

import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';
import { useAuth } from '@discordia/core';
import { useChannelRealtime, useUnread } from '@discordia/core';
import { useServerMembers, useServerPermissions, useServerRoles } from '@discordia/core';
import { useUserProfiles } from '@discordia/core';
import type { Channel, MentionCandidate, RoleMentionCandidate } from '@discordia/core';

import { ACK_DEBOUNCE_MS, useDocumentVisible } from '../../hooks/useDocumentVisible';
import { useChannelReadRefresh } from '../../hooks/useChannelReadRefresh';

export { ACK_DEBOUNCE_MS };

interface ChannelViewProps {
  channelId: string;
  channel?: Channel;
  serverId?: string;
  onAccessDenied?: () => void;
}

export function ChannelView({ channelId, channel, serverId, onAccessDenied }: ChannelViewProps) {
  const { user } = useAuth();
  const [sendDenied, setSendDenied] = useState(false);
  const [readDenied, setReadDenied] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState<{ content: string } | null>(null);
  const handleReadForbidden = () => {
    setReadDenied(true);
    onAccessDenied?.();
  };
  const readRefresh = useChannelReadRefresh(channelId, handleReadForbidden);
  const conversation = useChannelRealtime(readDenied ? undefined : channelId, {
    canSend: !sendDenied && !readDenied && !readRefresh.checking && !readRefresh.error,
    onReadForbidden: handleReadForbidden,
    onSendForbidden: (content) => {
      setSendDenied(true);
      setRestoredDraft({ content });
      // A send 403 does not distinguish loss of VIEW from loss of SEND.
      void readRefresh.refresh();
    },
  });
  const currentUserId = user?.id ?? null;
  const { markChannelRead, setActiveChannel } = useUnread();
  const isVisible = useDocumentVisible();
  const { lastMessageId } = conversation;

  // Mientras está abierto, el canal no se muestra como sin leer y su actividad
  // en vivo no lo marca: lo marca leído el ack de abajo.
  useEffect(() => {
    setActiveChannel(readDenied ? null : channelId);
    return () => setActiveChannel(null);
  }, [channelId, readDenied, setActiveChannel]);

  // Ack con el messageId del último mensaje cargado (nunca el reloj del
  // cliente), al abrir y cada vez que cambia, solo con la pestaña visible.
  useEffect(() => {
    if (!lastMessageId || !isVisible || readDenied) return;
    const timer = setTimeout(() => markChannelRead(channelId, lastMessageId), ACK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [channelId, lastMessageId, isVisible, markChannelRead, readDenied]);

  const title = channel ? `#${channel.name}` : 'Canal';
  const isReadOnly = channel?.type === 'VOICE';
  const sendingUnavailable =
    isReadOnly ||
    sendDenied ||
    conversation.isLoading ||
    Boolean(conversation.error) ||
    readRefresh.checking ||
    Boolean(readRefresh.error);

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

  // Roles del servidor para mencionar (`@rol`, CA2) y para mostrar el nombre del
  // chip en los mensajes. Misma caché por servidor que los miembros.
  const { roles } = useServerRoles(resolvedServerId);
  const roleCandidates = useMemo<RoleMentionCandidate[]>(
    () => roles.map((role) => ({ roleId: role.id, name: role.name })),
    [roles],
  );

  // CA3: el autocompletado ofrece `@everyone` solo si el backend confirma que el
  // usuario tiene MENTION_EVERYONE (por default o por rol). Ante error, no se ofrece.
  const { permissions } = useServerPermissions(resolvedServerId);
  const canMentionEveryone =
    permissions?.actorPermissions?.includes('MENTION_EVERYONE') ?? permissions?.canManage ?? false;
  const roleNames = useMemo(
    () => Object.fromEntries(roles.map((role) => [role.id, role.name])),
    [roles],
  );

  if (readDenied) return <p role="status">No tenés permiso para ver este canal.</p>;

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

      <MessageList
        conversation={conversation}
        currentUserId={currentUserId}
        roleNames={roleNames}
        disableRetries={sendingUnavailable}
      />

      {readRefresh.error && (
        <div className="connection-banner" role="alert">
          <span>{readRefresh.error}</span>
          <button
            className="secondary-button"
            onClick={() => void readRefresh.refresh()}
            type="button"
          >
            Reintentar comprobación
          </button>
        </div>
      )}

      <MessageComposer
        channelName={channel?.name}
        disabled={sendingUnavailable}
        disabledReason={
          sendDenied
            ? 'No tenés permiso para enviar mensajes en este canal'
            : sendingUnavailable
              ? 'El envío está deshabilitado hasta comprobar el acceso al canal.'
              : undefined
        }
        restoredDraft={restoredDraft}
        canMentionEveryone={canMentionEveryone}
        mentionCandidates={mentionCandidates}
        onSend={conversation.send}
        roleCandidates={roleCandidates}
      />
    </div>
  );
}
