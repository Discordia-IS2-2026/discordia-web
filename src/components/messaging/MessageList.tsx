import { useLayoutEffect, useMemo, useRef } from 'react';

import { MessageItem } from './MessageItem';
import type { ConversationView, Message } from '@discordia/core';
import {
  extractMentionedUserIds,
  mentionLabel,
  roleMentionLabel,
  splitMessageContent,
  useUserProfiles,
} from '@discordia/core';

interface MessageListProps {
  conversation: ConversationView;
  currentUserId: string | null;
  roleNames?: Record<string, string>;
  emptyDescription?: string;
  disableRetries?: boolean;
  /** Solo canales de servidor (no MDs): habilita "Reportar mensaje". */
  onReport?: (message: Message) => void;
}

export function MessageList({
  conversation,
  currentUserId,
  roleNames = {},
  emptyDescription = 'Sé el primero en escribir en este canal.',
  disableRetries = false,
  onReport,
}: MessageListProps) {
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
    reload,
    retry,
    edit,
    remove,
    toggleReaction,
    loadReactions,
  } = conversation;

  const containerRef = useRef<HTMLDivElement>(null);
  const lastRenderedIdRef = useRef<string | null>(null);
  const isAtBottomRef = useRef(true);
  const anchorRef = useRef<{ height: number; top: number } | null>(null);

  const loadOlderAnchored = () => {
    const element = containerRef.current;
    if (element) {
      anchorRef.current = { height: element.scrollHeight, top: element.scrollTop };
    }
    void loadOlder();
  };

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    isAtBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    if (element.scrollTop < 60 && hasMore && !isLoadingOlder) {
      loadOlderAnchored();
    }
  };

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const anchor = anchorRef.current;
    if (anchor) {
      element.scrollTop = anchor.top + (element.scrollHeight - anchor.height);
      anchorRef.current = null;
    } else {
      const newestId = messages.length > 0 ? messages[messages.length - 1].messageId : null;
      const isFirstRender = lastRenderedIdRef.current === null && newestId !== null;
      if (isFirstRender || isAtBottomRef.current) {
        element.scrollTop = element.scrollHeight;
      }
    }
    lastRenderedIdRef.current =
      messages.length > 0 ? messages[messages.length - 1].messageId : null;
  }, [messages, pending.length]);

  useLayoutEffect(() => {
    if (!isLoadingOlder) anchorRef.current = null;
  }, [isLoadingOlder]);

  const authorIds = useMemo(() => {
    const ids = messages.map((message) => message.authorId).filter(Boolean);
    for (const message of messages) {
      for (const userId of message.mentions ?? []) ids.push(userId);
    }
    for (const item of pending) {
      for (const userId of extractMentionedUserIds(item.content)) ids.push(userId);
    }
    if (currentUserId) ids.push(currentUserId);
    return ids;
  }, [messages, pending, currentUserId]);
  const profiles = useUserProfiles(authorIds);
  const ownInitial = currentUserId
    ? (profiles[currentUserId]?.name ?? currentUserId).slice(0, 1).toUpperCase()
    : '·';

  if (isLoading) {
    return (
      <div className="message-list" ref={containerRef}>
        <p className="message-list-status">Cargando mensajes…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="message-list">
        <div className="message-empty" role="alert">
          <p>No se pudieron cargar los mensajes.</p>
          <span>{error}</span>
          <button
            className="secondary-button"
            onClick={() => void reload().catch(() => {})}
            type="button"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const isEmpty = messages.length === 0 && pending.length === 0;

  return (
    <div
      aria-live="polite"
      aria-relevant="additions"
      className="message-list"
      onScroll={handleScroll}
      ref={containerRef}
      role="log"
    >
      {hasMore && (
        <div className="message-load-older">
          <button
            className="secondary-button"
            disabled={isLoadingOlder}
            onClick={loadOlderAnchored}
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
          <span>{emptyDescription}</span>
        </div>
      ) : (
        <div className="message-list-items">
          {messages.map((message) => (
            <MessageItem
              author={profiles[message.authorId]}
              currentUserId={currentUserId}
              key={message.messageId}
              mentionedUsers={profiles}
              message={message}
              onEdit={edit}
              onLoadReactions={loadReactions}
              onRemove={remove}
              onReport={onReport}
              onToggleReaction={toggleReaction}
              reactionDetail={reactionDetails[message.messageId] ?? {}}
              roleNames={roleNames}
            />
          ))}

          {pending.map((item) => (
            <article
              className={`message-row pending${item.status === 'failed' ? ' failed' : ''}${
                currentUserId &&
                extractMentionedUserIds(item.content).includes(currentUserId.toLowerCase())
                  ? ' mentioned'
                  : ''
              }`}
              key={item.clientMsgId}
            >
              <div className="message-avatar" aria-hidden="true">
                {ownInitial}
              </div>
              <div className="message-body">
                <div className="message-meta">
                  <span className="message-author">Tú</span>
                  <span className="message-time">
                    {item.status === 'failed' ? 'No enviado' : 'Enviando…'}
                  </span>
                </div>
                <p className="message-content">
                  {splitMessageContent(item.content, extractMentionedUserIds(item.content)).map(
                    (segment, index) => {
                      if (segment.type === 'mention') {
                        return (
                          <span className="mention" key={`mention-${index}`}>
                            @{mentionLabel(segment.userId, profiles)}
                          </span>
                        );
                      }
                      if (segment.type === 'role') {
                        return (
                          <span className="mention mention-role" key={`role-${index}`}>
                            @{roleMentionLabel(segment.roleId, roleNames)}
                          </span>
                        );
                      }
                      if (segment.type === 'everyone') {
                        return (
                          <span className="mention mention-everyone" key={`everyone-${index}`}>
                            @everyone
                          </span>
                        );
                      }
                      return <span key={`text-${index}`}>{segment.value}</span>;
                    },
                  )}
                </p>
                {item.status === 'failed' && (
                  <p className="message-error">
                    {item.error ?? 'No se pudo enviar.'}
                    <button
                      className="message-action-button"
                      disabled={disableRetries}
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
