import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';
import { useAuth } from '../../hooks/useAuth';
import { useChannelRealtime } from '../../hooks/useChannelRealtime';
import type { Channel } from '../../types/server';

interface ChannelViewProps {
  channelId: string;
  channel?: Channel;
}

export function ChannelView({ channelId, channel }: ChannelViewProps) {
  const { user } = useAuth();
  const conversation = useChannelRealtime(channelId);
  const currentUserId = user?.id ?? null;

  const title = channel ? `#${channel.name}` : 'Canal';
  const isReadOnly = channel?.type === 'VOICE';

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
        onSend={conversation.send}
      />
    </div>
  );
}
