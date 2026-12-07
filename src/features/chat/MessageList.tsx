import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { extractMentionedUserIds, gifAsAttachment, useUserProfiles } from '@discordia/core';
import type { ConversationView, Message } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Spinner } from '../../ui/Spinner';
import { PinSystemNotice } from '../pins/PinSystemNotice';
import { MessageThreadCard, ThreadSystemNotice } from '../threads/ThreadSystemNotice';
import { MessageAttachments } from './MessageAttachments';
import { MessageContent } from './MessageContent';
import { MessageItem } from './MessageItem';
import { dayKey, formatDayDivider } from './messageFormat';
import { ReplyPreview } from './ReplyPreview';
import { buildTimeline } from './systemEvents';
import type { ChannelSystemEvent, MessageThreadLink, TimelineItem } from './systemEvents';

interface MessageListProps {
  conversation: ConversationView;
  currentUserId: string | null;
  focusMessageId?: string;
  /** Pedido de saltar a un mensaje (p. ej. desde los fijados); `key` permite repetirlo. */
  jumpRequest?: { messageId: string; key: number } | null;
  roleNames?: Record<string, string>;
  emptyDescription?: string;
  disableRetries?: boolean;
  /** Solo canales de servidor (no MDs): habilita "Reportar mensaje". */
  onReport?: (message: Message) => void;
  variant?: 'channel' | 'bubble';
  /** Encabezado del comienzo de la conversación (se ve al llegar al principio). */
  welcome?: ReactNode;
  /** Aislado temporalmente: sin editar ni sumar reacciones (ver MessageItem). */
  restrictedNotice?: string | null;
  /** Con MANAGE_MESSAGES: eliminar también los mensajes de otros. */
  canManageMessages?: boolean;
  /** Solo canales: "Responder" en cada mensaje. */
  onReply?: (message: Message) => void;
  /** Solo canales: crear un hilo a partir de un mensaje. */
  onCreateThread?: (message: Message) => void;
  /** Con PIN_MESSAGES: fijar o desfijar un mensaje. */
  onTogglePin?: (message: Message) => Promise<void>;
  /** Abrir la lista de fijados desde el aviso "X fijó un mensaje". */
  onOpenPins?: () => void;
  /** Cómo nombra el aviso de fijado al lugar: "este canal" o "este chat". */
  pinScope?: string;
  /** Mensaje que se está respondiendo en el composer (queda resaltado). */
  replyingToId?: string | null;
  /**
   * Ir a un mensaje citado que no está cargado (p. ej. abrir el canal alrededor de
   * él). Si está cargado, la lista hace scroll sola.
   */
  onJumpToMessage?: (messageId: string) => void;
  /** Avisos del sistema ("X inició un hilo") intercalados por fecha. */
  systemEvents?: readonly ChannelSystemEvent[];
  /** Hilos creados a partir de un mensaje, por id del mensaje original. */
  messageThreads?: Readonly<Record<string, MessageThreadLink>>;
  /** Solo canales: votar y terminar encuestas. */
  onVotePoll?: (messageId: string, answerIds: number[]) => Promise<void>;
  onEndPoll?: (messageId: string) => Promise<void>;
  /** Reenviar un mensaje a otro canal o chat privado. */
  onForward?: (message: Message) => void;
  /** Hilos: mensaje destacado como respuesta. */
  acceptedAnswerId?: string | null;
  /** Hilos, solo quien lo inició: destacar o quitar un mensaje como respuesta. */
  onToggleAcceptedAnswer?: (message: Message) => void;
}

const NO_EVENTS: readonly ChannelSystemEvent[] = [];

/**
 * Historial con scroll anclado: se queda abajo si estabas abajo, carga los
 * anteriores al llegar arriba sin saltar, y solo anima lo que llega en vivo.
 */
export function MessageList({
  conversation,
  currentUserId,
  focusMessageId,
  jumpRequest,
  roleNames = {},
  emptyDescription = 'Sé el primero en escribir en este canal.',
  disableRetries = false,
  onReport,
  variant = 'channel',
  welcome,
  restrictedNotice = null,
  canManageMessages = false,
  onReply,
  onCreateThread,
  onTogglePin,
  onOpenPins,
  pinScope = 'este canal',
  replyingToId = null,
  onJumpToMessage,
  systemEvents = NO_EVENTS,
  messageThreads,
  onVotePoll,
  onEndPoll,
  onForward,
  acceptedAnswerId = null,
  onToggleAcceptedAnswer,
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
    discard,
    edit,
    remove,
    toggleReaction,
    loadReactions,
  } = conversation;

  const containerRef = useRef<HTMLDivElement>(null);
  const lastRenderedIdRef = useRef<string | null>(null);
  const isAtBottomRef = useRef(true);
  const anchorRef = useRef<{ height: number; top: number } | null>(null);
  const focusedRef = useRef<string | null>(null);
  // Los mensajes del historial inicial no se animan; los que llegan después sí.
  const initialIds = useRef<Set<string> | null>(null);
  if (!isLoading && initialIds.current === null)
    initialIds.current = new Set(messages.map((message) => message.messageId));

  const loadOlderAnchored = () => {
    const element = containerRef.current;
    if (element) anchorRef.current = { height: element.scrollHeight, top: element.scrollTop };
    void loadOlder();
  };

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    isAtBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    if (element.scrollTop < 60 && hasMore && !isLoadingOlder) loadOlderAnchored();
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
      if (isFirstRender || isAtBottomRef.current) element.scrollTop = element.scrollHeight;
    }
    lastRenderedIdRef.current =
      messages.length > 0 ? messages[messages.length - 1].messageId : null;
  }, [messages, pending.length, systemEvents.length]);

  useLayoutEffect(() => {
    if (!isLoadingOlder) anchorRef.current = null;
  }, [isLoadingOlder]);

  useLayoutEffect(() => {
    if (!focusMessageId || isLoading || focusedRef.current === focusMessageId) return;
    const row = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
    ).find((element) => element.dataset.messageId === focusMessageId);
    if (!row) return;
    row.scrollIntoView?.({ block: 'center' });
    focusedRef.current = focusMessageId;
    isAtBottomRef.current = false;
  }, [focusMessageId, isLoading, messages]);

  // Resaltado breve del original al que se saltó desde una cita.
  const [flashId, setFlashId] = useState<string | null>(null);
  useEffect(() => {
    if (!flashId) return;
    const timer = window.setTimeout(() => setFlashId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [flashId]);

  const messagesById = useMemo(
    () => new Map(messages.map((message) => [message.messageId, message] as const)),
    [messages],
  );

  const jumpTo = (messageId: string) => {
    const row = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
    ).find((element) => element.dataset.messageId === messageId);
    if (!row) {
      onJumpToMessage?.(messageId);
      return;
    }
    row.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    isAtBottomRef.current = false;
    setFlashId(messageId);
  };

  const jumpToRef = useRef(jumpTo);
  jumpToRef.current = jumpTo;
  useEffect(() => {
    if (jumpRequest) jumpToRef.current(jumpRequest.messageId);
  }, [jumpRequest]);

  const replyPreviewFor = (reply: Message['replyTo']) =>
    reply ? (
      <ReplyPreview
        currentUserId={currentUserId}
        onJump={jumpTo}
        original={messagesById.get(reply.messageId)}
        profiles={profiles}
        reply={reply}
        roleNames={roleNames}
      />
    ) : undefined;

  const userIds = useMemo(() => {
    const ids = messages.map((message) => message.authorId).filter(Boolean);
    for (const message of messages) for (const userId of message.mentions ?? []) ids.push(userId);
    // Autor y menciones de los mensajes citados (para la cita de cada respuesta).
    const replies = [
      ...messages.map((message) => message.replyTo),
      ...pending.map((item) => item.replyTo?.reply),
    ];
    for (const reply of replies) {
      if (reply?.authorId) ids.push(reply.authorId);
      for (const userId of reply?.mentions ?? []) ids.push(userId);
    }
    for (const item of pending) ids.push(...extractMentionedUserIds(item.content));
    for (const event of systemEvents) ids.push(event.actorId);
    if (currentUserId) ids.push(currentUserId);
    return ids;
  }, [messages, pending, currentUserId, systemEvents]);
  const timeline = useMemo(
    () =>
      // Un aviso del sistema borrado no se dibuja: tampoco cuenta para los separadores.
      buildTimeline(messages, systemEvents, hasMore).filter(
        (item) => !(item.type === 'message' && item.message.system && item.message.deleted),
      ),
    [messages, systemEvents, hasMore],
  );
  const profiles = useUserProfiles(userIds);

  // Si se mandó algo mientras carga (queda en cola), se muestra la lista con lo
  // encolado y el aviso de carga arriba; si no, solo el aviso.
  if (isLoading && pending.length === 0) {
    return (
      <div
        className="flex flex-1 items-center justify-center gap-2 text-sm text-fg-subtle"
        ref={containerRef}
      >
        <Spinner /> Cargando mensajes…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="grid justify-items-center gap-2 text-center" role="alert">
          <p className="font-semibold">No se pudieron cargar los mensajes.</p>
          <span className="text-sm text-fg-subtle">{error}</span>
          <Button onClick={() => void reload().catch(() => {})} size="sm" variant="secondary">
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  const isEmpty = timeline.length === 0 && pending.length === 0;
  const bubble = variant === 'bubble';

  const renderTimelineItem = (item: TimelineItem) => {
    if (item.type === 'system')
      return (
        <ThreadSystemNotice
          actor={profiles[item.event.actorId]}
          event={item.event}
          onJump={jumpTo}
          key={item.event.id}
        />
      );
    const { message } = item;
    // Aviso del sistema ("X fijó un mensaje"); uno borrado no se muestra.
    if (message.system) {
      return (
        <PinSystemNotice
          actor={profiles[message.authorId]}
          currentUserId={currentUserId}
          key={message.messageId}
          message={message}
          onJump={jumpTo}
          onOpenPins={onOpenPins}
          onRemove={remove}
          scope={pinScope}
        />
      );
    }
    const thread = messageThreads?.[message.messageId];
    return (
      <MessageItem
        author={profiles[message.authorId]}
        currentUserId={currentUserId}
        focused={message.messageId === focusMessageId || message.messageId === flashId}
        isNew={!initialIds.current?.has(message.messageId)}
        key={message.messageId}
        mentionedUsers={profiles}
        message={message}
        onEdit={edit}
        onLoadReactions={loadReactions}
        onRemove={remove}
        onReply={onReply}
        onCreateThread={onCreateThread}
        onTogglePin={onTogglePin}
        onForward={onForward}
        acceptedAnswer={message.messageId === acceptedAnswerId}
        onToggleAcceptedAnswer={onToggleAcceptedAnswer}
        onEndPoll={onEndPoll}
        onReport={onReport}
        onVotePoll={onVotePoll}
        onToggleReaction={toggleReaction}
        reactionDetail={reactionDetails[message.messageId] ?? {}}
        replying={message.messageId === replyingToId}
        replyPreview={bubble ? undefined : replyPreviewFor(message.replyTo)}
        restrictedNotice={restrictedNotice}
        canManageMessages={canManageMessages}
        roleNames={roleNames}
        threadCard={thread ? <MessageThreadCard thread={thread} /> : undefined}
        variant={variant}
      />
    );
  };

  return (
    <div
      aria-live="polite"
      aria-relevant="additions"
      className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
      onScroll={handleScroll}
      ref={containerRef}
      role="log"
    >
      <div>
        {hasMore ? (
          <div className={cx('flex flex-col items-center gap-1', bubble ? 'mb-4' : 'mb-2')}>
            <Button
              loading={isLoadingOlder}
              onClick={loadOlderAnchored}
              size="sm"
              variant="secondary"
            >
              {isLoadingOlder ? 'Cargando…' : 'Cargar mensajes anteriores'}
            </Button>
            {olderError && <span className="text-xs text-danger-300">{olderError}</span>}
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-fg-subtle">
            <Spinner /> Cargando mensajes…
          </div>
        ) : (
          welcome
        )}

        {isEmpty ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold">Todavía no hay mensajes.</p>
            <span className="mt-1 block text-xs text-fg-subtle">{emptyDescription}</span>
          </div>
        ) : (
          <div className="space-y-1">
            {timeline.map((item, index) => {
              const at = timelineDate(item);
              const newDay =
                index === 0 || dayKey(at) !== dayKey(timelineDate(timeline[index - 1]));
              return (
                // El separador ocupa siempre su lugar (o false) para no remontar el mensaje.
                <Fragment key={timelineKey(item)}>
                  {newDay && <DayDivider iso={at} />}
                  {renderTimelineItem(item)}
                </Fragment>
              );
            })}
            {pending.length > 0 &&
              (timeline.length === 0 ||
                dayKey(timelineDate(timeline[timeline.length - 1])) !==
                  dayKey(new Date().toISOString())) && (
                <DayDivider iso={new Date().toISOString()} />
              )}

            {pending.map((item) => {
              const failed = item.status === 'failed';
              const mentions = extractMentionedUserIds(item.content);
              const mentioned = Boolean(
                currentUserId && mentions.includes(currentUserId.toLowerCase()),
              );
              const files = item.gif
                ? [{ ...gifAsAttachment(item.gif), key: `gif-${item.clientMsgId}` }]
                : (item.attachments ?? []).map((file) => ({
                    key: file.id,
                    name: file.name,
                    contentType: file.contentType,
                    sizeBytes: file.sizeBytes,
                    url: file.previewUrl,
                  }));
              const content = (
                <>
                  {(item.content.length > 0 || files.length === 0) && (
                    <MessageContent
                      className={cx(
                        bubble
                          ? 'text-[14px] leading-5'
                          : 'mt-0.5 text-[16px] leading-6 text-fg-secondary',
                      )}
                      content={item.content}
                      currentUserId={currentUserId}
                      mentions={mentions}
                      roleNames={roleNames}
                      users={profiles}
                    />
                  )}
                  <MessageAttachments attachments={files} pending />
                </>
              );
              const status = (
                <span className={cx('text-[10px]', failed ? 'text-danger-300' : 'text-fg-faint')}>
                  {failed ? 'No enviado' : 'Enviando…'}
                </span>
              );
              const failure = failed && (
                <p className="mt-1 text-xs text-danger-300">
                  {item.error ?? 'No se pudo enviar.'}{' '}
                  {item.blocked && discard ? (
                    // Reintentar el mismo texto volvería a fallar: solo se descarta.
                    <button
                      className="font-semibold underline"
                      onClick={() => discard(item.clientMsgId)}
                      type="button"
                    >
                      Descartar
                    </button>
                  ) : (
                    <button
                      className="font-semibold underline disabled:opacity-50"
                      disabled={disableRetries}
                      onClick={() => void retry(item.clientMsgId)}
                      type="button"
                    >
                      Reintentar
                    </button>
                  )}
                </p>
              );
              return (
                <article
                  className={cx(
                    'animate-message-in',
                    failed ? 'opacity-100' : 'opacity-70',
                    bubble
                      ? 'flex justify-end px-1 py-1'
                      : '-mx-3 flex items-start gap-3 px-3 py-1.5',
                  )}
                  data-mentioned={mentioned || undefined}
                  data-message-row=""
                  data-pending={item.status}
                  key={item.clientMsgId}
                >
                  {bubble ? (
                    <div className="max-w-[78%] rounded-2xl rounded-br-md bg-primary-500 px-4 py-3">
                      {content}
                      <p className="mt-1 text-right">{status}</p>
                      {failure}
                    </div>
                  ) : (
                    <>
                      <Avatar
                        className={cx('rounded-avatar-lg', item.replyTo && 'mt-5')}
                        id={currentUserId ?? 'me'}
                        name={currentUserId ? (profiles[currentUserId]?.name ?? '·') : '·'}
                        src={currentUserId ? profiles[currentUserId]?.avatar_url : null}
                      />
                      <div className="min-w-0 flex-1">
                        {replyPreviewFor(item.replyTo?.reply)}
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-bold">Tú</span>
                          {status}
                        </div>
                        {content}
                        {failure}
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const timelineDate = (item: TimelineItem): string =>
  item.type === 'message' ? item.message.createdAt : item.event.createdAt;

const timelineKey = (item: TimelineItem): string =>
  item.type === 'message' ? item.message.messageId : item.event.id;

/** Línea con la fecha entre los mensajes de días distintos, como Discord. */
function DayDivider({ iso }: { iso: string }) {
  const label = formatDayDivider(iso);
  return (
    <div
      aria-label={label}
      className="my-4 flex items-center gap-3 text-xs font-semibold text-fg-subtle"
      data-day-divider=""
      role="separator"
    >
      <span className="h-px flex-1 bg-white/10" />
      <span>{label}</span>
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}
