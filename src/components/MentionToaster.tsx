import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserProfiles } from '@discordia/core';
import type { ChannelNotification, MentionNotification } from '@discordia/core';

const AUTO_DISMISS_MS = 8000;

interface ToastProps {
  notification: MentionNotification | ChannelNotification;
  title: string;
  text: ReactNode;
  onDismiss: (messageId: string) => void;
}

function Toast({ notification, title, text, onDismiss }: ToastProps) {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(notification.messageId), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notification.messageId, onDismiss]);

  return (
    <div className="mention-toast" role="alert">
      <button
        className="mention-toast-body"
        onClick={() => {
          onDismiss(notification.messageId);
          navigate(`/servers/${notification.serverId}/channels/${notification.channelId}`);
        }}
        type="button"
      >
        <span className="mention-toast-title">{title}</span>
        <span className="mention-toast-text">{text}</span>
      </button>
      <button
        aria-label="Descartar notificación"
        className="mention-toast-close"
        onClick={() => onDismiss(notification.messageId)}
        type="button"
      >
        ×
      </button>
    </div>
  );
}

interface MentionToasterProps {
  mentions: MentionNotification[];
  onDismiss: (messageId: string) => void;
  /** Mensajes nuevos en canales con nivel `all` (`channel.notification`). */
  messages?: ChannelNotification[];
  onDismissMessage?: (messageId: string) => void;
}

/**
 * Avisos en vivo: menciones (`mention.received`, ver useMentionNotifications) y
 * mensajes de canales con nivel `all` (`channel.notification`, ver
 * useChannelNotifications).
 */
export function MentionToaster({
  mentions,
  onDismiss,
  messages = [],
  onDismissMessage = () => undefined,
}: MentionToasterProps) {
  const authorIds = [...mentions, ...messages].map((item) => item.authorId);
  const profiles = useUserProfiles(authorIds);
  const authorName = (authorId: string) => profiles[authorId]?.name ?? authorId.slice(0, 8);

  if (mentions.length === 0 && messages.length === 0) return null;

  return (
    <div aria-label="Notificaciones de menciones" className="mention-toaster" role="region">
      {mentions.map((mention) => (
        <Toast
          key={mention.messageId}
          notification={mention}
          title="Te mencionaron"
          text={
            <>
              <strong>{authorName(mention.authorId)}</strong> te mencionó en un canal.
            </>
          }
          onDismiss={onDismiss}
        />
      ))}
      {messages.map((message) => (
        <Toast
          key={message.messageId}
          notification={message}
          title="Mensaje nuevo"
          text={
            <>
              <strong>{authorName(message.authorId)}</strong> escribió en un canal.
            </>
          }
          onDismiss={onDismissMessage}
        />
      ))}
    </div>
  );
}
