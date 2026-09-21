import { useEffect, useRef } from 'react';

import { MessageItem } from './MessageItem';
import type { UseChannelRealtimeResult } from '../../hooks/useChannelRealtime';

interface MessageListProps {
  conversation: UseChannelRealtimeResult;
  currentUserId: string | null;
}

export function MessageList({ conversation, currentUserId }: MessageListProps) {
  const {
    messages,
    pending,
    isLoading,
    error,
    isLoadingOlder,
    olderError,
    hasMore,
    reactionDetails,
    loadOlder,
    retry,
    edit,
    remove,
    toggleReaction,
    loadReactions,
  } = conversation;

  const containerRef = useRef<HTMLDivElement>(null);
  const lastRenderedIdRef = useRef<string | null>(null);
  const isAtBottomRef = useRef(true);

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    isAtBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    if (element.scrollTop < 60 && hasMore && !isLoadingOlder) {
      void loadOlder();
    }
  };

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const newestId = messages.length > 0 ? messages[messages.length - 1].messageId : null;
    const isFirstRender = lastRenderedIdRef.current === null && newestId !== null;
    if (isFirstRender || isAtBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
    lastRenderedIdRef.current = newestId;
  }, [messages, pending.length]);

  if (isLoading) {
    return (
      <div className="message-list" ref={containerRef}>
        <p className="message-list-status">Cargando mensajes…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="message-list" ref={containerRef}>
        <p className="message-list-status error" role="alert">
          {error}
        </p>
      </div>
    );
  }

  const isEmpty = messages.length === 0 && pending.length === 0;

  return (
    <div className="message-list" onScroll={handleScroll} ref={containerRef}>
      {hasMore && (
        <div className="message-load-older">
          <button
            className="secondary-button"
            disabled={isLoadingOlder}
            onClick={() => void loadOlder()}
            type="button"
          >
            {isLoadingOlder ? 'Cargando…' : 'Cargar mensajes anteriores'}
          </button>
          {olderError && <span className="message-error">{olderError}</span>}
        </div>
      )}

      {isEmpty ? (
        <div className="message-empty">
          <p>Todavía no hay mensajes.</p>
          <span>Sé el primero en escribir en este canal.</span>
        </div>
      ) : (
        <div className="message-list-items">
          {messages.map((message) => (
            <MessageItem
              currentUserId={currentUserId}
              key={message.messageId}
              message={message}
              onEdit={edit}
              onLoadReactions={loadReactions}
              onRemove={remove}
              onToggleReaction={toggleReaction}
              reactionDetail={reactionDetails[message.messageId] ?? {}}
            />
          ))}

          {pending.map((item) => (
            <article
              className={`message-row pending${item.status === 'failed' ? ' failed' : ''}`}
              key={item.clientMsgId}
            >
              <div className="message-avatar" aria-hidden="true">
                {currentUserId ? currentUserId.slice(0, 1).toUpperCase() : '·'}
              </div>
              <div className="message-body">
                <div className="message-meta">
                  <span className="message-author">Tú</span>
                  <span className="message-time">
                    {item.status === 'failed' ? 'No enviado' : 'Enviando…'}
                  </span>
                </div>
                <p className="message-content">{item.content}</p>
                {item.status === 'failed' && (
                  <p className="message-error">
                    {item.error ?? 'No se pudo enviar.'}
                    <button
                      className="message-action-button"
                      onClick={() => void retry(item.clientMsgId)}
                      type="button"
                    >
                      Reintentar
                    </button>
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
