import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { useUserProfiles } from '@discordia/core';
import type { MentionNotification } from '@discordia/core';

const AUTO_DISMISS_MS = 8000;

interface MentionToastProps {
  mention: MentionNotification;
  authorName: string;
  onDismiss: (messageId: string) => void;
}

function MentionToast({ mention, authorName, onDismiss }: MentionToastProps) {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(mention.messageId), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [mention.messageId, onDismiss]);

  return (
    <div className="mention-toast" role="alert">
      <button
        className="mention-toast-body"
        onClick={() => {
          onDismiss(mention.messageId);
          navigate(`/servers/${mention.serverId}/channels/${mention.channelId}`);
        }}
        type="button"
      >
        <span className="mention-toast-title">Te mencionaron</span>
        <span className="mention-toast-text">
          <strong>{authorName}</strong> te mencionó en un canal.
        </span>
      </button>
      <button
        aria-label="Descartar notificación"
        className="mention-toast-close"
        onClick={() => onDismiss(mention.messageId)}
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
}

/** Avisos en vivo de menciones (`mention.received`). Ver useMentionNotifications. */
export function MentionToaster({ mentions, onDismiss }: MentionToasterProps) {
  const authorIds = mentions.map((mention) => mention.authorId);
  const profiles = useUserProfiles(authorIds);

  if (mentions.length === 0) return null;

  return (
    <div aria-label="Notificaciones de menciones" className="mention-toaster" role="region">
      {mentions.map((mention) => (
        <MentionToast
          authorName={profiles[mention.authorId]?.name ?? mention.authorId.slice(0, 8)}
          key={mention.messageId}
          mention={mention}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}
