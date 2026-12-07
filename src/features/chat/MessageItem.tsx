import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  ApiError,
  FORWARDED_LABEL,
  canForwardMessage,
  deletedMessageText,
  reactionErrorMessage,
  reactionEmojiAccess,
  reactionEmojiAccessMessage,
  rememberReactionRejection,
  reactionErrorCode,
  forwardedSourceLabel,
  getUserErrorMessage,
  memberTimedOutMessage,
  mentionsUser,
  pinErrorMessage,
} from '@discordia/core';
import type { Message, PublicUser } from '@discordia/core';

import { useToast } from '../../state/ToastContext';
import { useCustomEmojiPicker } from '../premium/customEmojis';
import { usePremium } from '../premium/PremiumContext';
import { rememberReaction } from '../../components/messaging/recentEmojis';
import { Avatar } from '../../ui/Avatar';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { PollCard } from '../polls/PollCard';
import { MessageAttachments } from './MessageAttachments';
import { MessageContent } from './MessageContent';
import { MessageEditor } from './MessageEditor';
import { MessageComponents } from './MessageComponents';
import { MessageEmbeds } from './MessageEmbeds';
import { formatTime } from './messageFormat';
import { MessageToolbar } from './MessageToolbar';
import { ReactionChip } from './ReactionChip';

/**
 * Mensaje reenviado (como en Discord): el contenido va con una línea al costado,
 * la etiqueta "Reenviado" arriba y, si quien reenvió lo eligió, de dónde viene.
 */
function ForwardedFrame({
  forwarded,
  bubble,
  isOwn,
  children,
}: {
  forwarded: Message['forwarded'];
  bubble: boolean;
  isOwn: boolean;
  children: ReactNode;
}) {
  if (!forwarded) return <>{children}</>;
  const source = forwardedSourceLabel(forwarded.source);
  const muted = bubble && isOwn ? 'text-primary-100' : 'text-fg-subtle';
  return (
    <div
      className={cx(
        'mt-0.5 border-l-2 pl-3',
        bubble && isOwn ? 'border-white/40' : 'border-white/15',
      )}
      data-forwarded=""
    >
      <p className={cx('flex items-center gap-1 text-xs italic', muted)}>
        <Icon name="forward" size={12} />
        {FORWARDED_LABEL}
      </p>
      {children}
      {source && (
        <p className={cx('mt-1 truncate text-[11px]', muted)} title={`Reenviado desde ${source}`}>
          {source}
        </p>
      )}
    </div>
  );
}

const errorMessage = (error: unknown, fallback: string) =>
  memberTimedOutMessage(error) ?? (error instanceof Error ? error.message : fallback);

export interface MessageItemProps {
  message: Message;
  currentUserId: string | null;
  /** Perfil público del autor; si todavía no se resolvió se usa el id corto. */
  author?: PublicUser;
  /** Perfiles de los usuarios mencionados en el contenido (id → perfil). */
  mentionedUsers?: Record<string, PublicUser>;
  /** Nombres de los roles mencionados (`<@&roleId>`) por id (CA2). */
  roleNames?: Record<string, string>;
  reactionDetail: Record<string, string[]>;
  onEdit: (messageId: string, content: string) => Promise<void>;
  onRemove: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onLoadReactions: (messageId: string) => Promise<void>;
  /** Solo en canales de servidor: reportar el mensaje de otro miembro a los moderadores. */
  onReport?: (message: Message) => void;
  /** Canal (avatar y nombre) o burbujas de conversación privada. */
  variant?: 'channel' | 'bubble';
  /** Llegó en vivo después de abrir la conversación: entra con animación. */
  isNew?: boolean;
  focused?: boolean;
  /**
   * Aislado temporalmente: el cartel a mostrar. No puede editar ni sumar reacciones;
   * sí borrar sus mensajes y quitar sus reacciones.
   */
  restrictedNotice?: string | null;
  /** Solo canales, con MANAGE_MESSAGES: eliminar también los mensajes de otros. */
  canManageMessages?: boolean;
  /** Solo canales: botón "Responder" en la barra del mensaje. */
  onReply?: (message: Message) => void;
  /** Solo canales: crear un hilo a partir de este mensaje. */
  onCreateThread?: (message: Message) => void;
  /** Solo canales, con PIN_MESSAGES: fijar o desfijar el mensaje. */
  onTogglePin?: (message: Message) => Promise<void>;
  /** Cita del mensaje al que responde (ReplyPreview), arriba del nombre. */
  replyPreview?: ReactNode;
  /** Es el mensaje que se está respondiendo en el composer: queda resaltado. */
  replying?: boolean;
  /** Tarjeta del hilo que nació de este mensaje, debajo del contenido. */
  threadCard?: ReactNode;
  /** Solo canales: votar en una encuesta (answerIds [] quita el voto). */
  onVotePoll?: (messageId: string, answerIds: number[]) => Promise<void>;
  /** Solo canales: el autor termina su encuesta. */
  onEndPoll?: (messageId: string) => Promise<void>;
  /** Reenviar el mensaje a otro canal o chat privado (abre el selector de destino). */
  onForward?: (message: Message) => void;
  /** Respuesta destacada del hilo resuelto (estilo Stack Overflow): queda en verde. */
  acceptedAnswer?: boolean;
  /** Solo quien inició el hilo: destacar o quitar este mensaje como respuesta. */
  onToggleAcceptedAnswer?: (message: Message) => void;
}

export function MessageItem({
  message,
  currentUserId,
  author,
  mentionedUsers = {},
  roleNames = {},
  reactionDetail,
  onEdit,
  onRemove,
  onToggleReaction,
  onLoadReactions,
  onReport,
  variant = 'channel',
  isNew = false,
  focused = false,
  restrictedNotice = null,
  canManageMessages = false,
  onReply,
  onCreateThread,
  onTogglePin,
  replyPreview,
  replying = false,
  threadCard,
  onVotePoll,
  onEndPoll,
  onForward,
  acceptedAnswer = false,
  onToggleAcceptedAnswer,
}: MessageItemProps) {
  const toast = useToast();
  const picker = useCustomEmojiPicker();
  const premium = usePremium();
  const [premiumDenied, setPremiumDenied] = useState(false);
  useEffect(() => setPremiumDenied(false), [picker.isPremium, premium.validUntil, currentUserId]);
  const customEmojis = { ...picker, isPremium: picker.isPremium && !premiumDenied };
  const access = (emoji: string) =>
    reactionEmojiAccess(
      emoji,
      customEmojis.emojis,
      customEmojis.currentServerId,
      customEmojis.isPremium,
    );
  const notifyReaction = (message: string) =>
    toast.show(message, { tone: 'error', key: 'reaction-error', duration: 3000 });
  const restricted = Boolean(restrictedNotice);
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadedReactions = useRef(false);

  const isOwn = Boolean(currentUserId && message.authorId === currentUserId);
  const name = isOwn ? 'Tú' : author?.name?.trim() || 'Usuario desconocido';
  const mentioned =
    !message.deleted &&
    mentionsUser(message.content, message.mentions, message.authorId, currentUserId);
  const reactions = Object.entries(reactionDetail).filter(([, users]) => users.length > 0);
  const hasUnloadedReactions = message.reactionsCount > 0 && reactions.length === 0;

  const loadReactions = async () => {
    try {
      await onLoadReactions(message.messageId);
    } catch {
      notifyReaction('No se pudieron cargar las reacciones. Revisá tu conexión.');
    }
  };
  // Carga las reacciones sola, sin pedir un "Ver reacciones".
  useEffect(() => {
    if (!hasUnloadedReactions || loadedReactions.current) return;
    loadedReactions.current = true;
    void loadReactions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnloadedReactions, message.messageId]);

  const pendingReactions = useRef(new Set<string>());
  const toggleReaction = async (emoji: string) => {
    if (pendingReactions.current.has(emoji)) return;
    const mine = Boolean(currentUserId && reactionDetail[emoji]?.includes(currentUserId));
    const permission = access(emoji);
    if (!mine && permission !== 'allowed') {
      notifyReaction(reactionEmojiAccessMessage(permission));
      return;
    }
    pendingReactions.current.add(emoji);
    try {
      await onToggleReaction(message.messageId, emoji);
      if (!mine) rememberReaction(emoji);
    } catch (error) {
      rememberReactionRejection(emoji, error);
      if (reactionErrorCode(error) === 'premium_required') {
        setPremiumDenied(true);
        void premium.refresh().catch(() => undefined);
      }
      notifyReaction(memberTimedOutMessage(error) ?? reactionErrorMessage(error));
    } finally {
      pendingReactions.current.delete(emoji);
    }
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onRemove(message.messageId);
      setIsConfirmingDelete(false);
    } catch (error) {
      setDeleteError(
        error instanceof ApiError && error.status === 403
          ? getUserErrorMessage(error, 'No se pudo eliminar.')
          : errorMessage(error, 'No se pudo eliminar.'),
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const bubble = variant === 'bubble';
  const body = (
    <>
      {message.deleted ? (
        <p className={cx('text-fg-faint italic', bubble ? 'text-sm' : 'text-[16px]')}>
          {bubble ? 'Este mensaje fue eliminado.' : deletedMessageText(message)}
        </p>
      ) : isEditing ? (
        <MessageEditor
          initial={message.content}
          onCancel={() => setIsEditing(false)}
          onSave={async (content) => {
            try {
              await onEdit(message.messageId, content);
              setIsEditing(false);
              setActionError(null);
            } catch (error) {
              setActionError(errorMessage(error, 'No se pudo editar.'));
            }
          }}
        />
      ) : message.poll ? (
        <PollCard
          currentUserId={currentUserId}
          disabledReason={restrictedNotice}
          isAuthor={isOwn}
          onEnd={onEndPoll ? () => onEndPoll(message.messageId) : undefined}
          onVote={onVotePoll ? (answerIds) => onVotePoll(message.messageId, answerIds) : undefined}
          poll={message.poll}
        />
      ) : (
        <ForwardedFrame bubble={bubble} forwarded={message.forwarded} isOwn={isOwn}>
          {/* Un mensaje solo con adjuntos no muestra un párrafo vacío. */}
          {(message.content.length > 0 || !message.attachments?.length) && (
            <MessageContent
              authorId={message.authorId}
              className={cx(
                bubble ? 'text-[14px] leading-5' : 'mt-0.5 text-[16px] leading-6 text-fg-secondary',
              )}
              content={message.content}
              currentUserId={currentUserId}
              linkTone={bubble && isOwn ? 'onPrimary' : 'default'}
              mentionedRoles={message.mentionedRoles}
              mentions={message.mentions}
              mentionsEveryone={message.mentionsEveryone}
              roleNames={roleNames}
              users={mentionedUsers}
            />
          )}
          <MessageAttachments
            attachments={(message.attachments ?? []).map((item) => ({ ...item, key: item.url }))}
            sender={{
              id: message.authorId,
              name: author?.name ?? name,
              avatarUrl: author?.avatar_url,
              sentAt: message.createdAt,
            }}
          />
          <MessageEmbeds embeds={message.embeds} onPrimary={bubble && isOwn} />
          <MessageComponents
            channelId={message.channelId}
            components={message.components}
            disabledReason={restrictedNotice}
            messageId={message.messageId}
            onPrimary={bubble && isOwn}
          />
        </ForwardedFrame>
      )}
      {reactions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {reactions.map(([emoji, users]) => (
            <ReactionChip
              count={users.length}
              emoji={emoji}
              key={emoji}
              disabled={
                !(currentUserId && users.includes(currentUserId)) &&
                (restricted || access(emoji) !== 'allowed')
              }
              locked={
                access(emoji) === 'premium' && !(currentUserId && users.includes(currentUserId))
              }
              disabledReason={
                restrictedNotice ??
                (access(emoji) !== 'allowed'
                  ? reactionEmojiAccessMessage(access(emoji))
                  : undefined)
              }
              mine={Boolean(currentUserId && users.includes(currentUserId))}
              onToggle={() => toggleReaction(emoji)}
            />
          ))}
        </div>
      )}
      {threadCard}
      {actionError && <p className="mt-1 text-xs text-danger-300">{actionError}</p>}
    </>
  );

  const toolbar = !message.deleted && (
    <MessageToolbar
      customEmojis={customEmojis}
      // Editar es siempre solo del autor.
      canDelete={isOwn || canManageMessages}
      // Las encuestas y los reenviados no se editan (como en Discord).
      canEdit={isOwn && !restricted && !message.poll && !message.forwarded}
      canReact={!restricted}
      canReport={Boolean(onReport && currentUserId && !isOwn)}
      onDelete={() => {
        setDeleteError(null);
        setIsConfirmingDelete(true);
      }}
      onEdit={() => setIsEditing(true)}
      onReact={toggleReaction}
      onReply={onReply ? () => onReply(message) : undefined}
      onCreateThread={onCreateThread ? () => onCreateThread(message) : undefined}
      onTogglePin={
        onTogglePin
          ? () =>
              void onTogglePin(message).then(
                () => setActionError(null),
                (error: unknown) =>
                  setActionError(
                    pinErrorMessage(
                      error,
                      message.pinned ? 'No se pudo desfijar.' : 'No se pudo fijar el mensaje.',
                    ),
                  ),
              )
          : undefined
      }
      pinned={Boolean(message.pinned)}
      acceptedAnswer={acceptedAnswer}
      onToggleAcceptedAnswer={
        onToggleAcceptedAnswer && !message.system
          ? () => onToggleAcceptedAnswer(message)
          : undefined
      }
      onForward={onForward && canForwardMessage(message) ? () => onForward(message) : undefined}
      onReport={() => onReport?.(message)}
    />
  );

  return (
    <article
      className={cx(
        'group relative',
        isNew && 'animate-message-in',
        focused && 'bg-primary-500/10 ring-1 ring-primary-400/50',
        replying && 'bg-primary-500/[0.07] shadow-[inset_2px_0_0_var(--color-primary-400)]',
        acceptedAnswer &&
          !message.deleted &&
          'bg-success-500/[0.07] shadow-[inset_2px_0_0_var(--color-success-400)]',
        bubble
          ? cx('flex px-1 py-1', isOwn ? 'justify-end' : 'justify-start')
          : cx(
              '-mx-3 flex items-start gap-3 rounded-xl px-3 py-1.5 hover:bg-white/[0.02]',
              mentioned && 'bg-warning-500/[0.06] shadow-[inset_2px_0_0_var(--color-warning-400)]',
            ),
      )}
      data-accepted-answer={(acceptedAnswer && !message.deleted) || undefined}
      data-mentioned={mentioned || undefined}
      data-message-row=""
      data-message-id={message.messageId}
    >
      {bubble ? (
        <div
          className={cx(
            'max-w-[78%] rounded-2xl px-4 py-3',
            isOwn
              ? 'rounded-br-md bg-primary-500 text-fg'
              : 'rounded-bl-md bg-bubble-incoming text-fg-soft',
            mentioned && 'ring-1 ring-warning-400/40',
          )}
        >
          {body}
          <p
            className={cx(
              'mt-1 text-right text-[9px]',
              isOwn ? 'text-primary-200' : 'text-fg-faint',
            )}
          >
            {formatTime(message.createdAt)}
            {message.edited && !message.deleted && ' · editado'}
            {message.pinned && !message.deleted && <span title="Mensaje fijado"> · fijado</span>}
          </p>
        </div>
      ) : (
        <>
          <Avatar
            // Con cita, el avatar baja a la altura del nombre (la cita va arriba).
            className={cx('rounded-avatar-lg shadow-lg', Boolean(replyPreview) && 'mt-5')}
            id={message.authorId}
            name={author?.name?.trim() || 'Usuario desconocido'}
            src={author?.avatar_url}
          />
          <div className="min-w-0 flex-1">
            {replyPreview}
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 truncate text-base font-bold" title={name}>
                {name}
              </span>
              <span className="shrink-0 text-xs text-fg-faint">
                {formatTime(message.createdAt)}
              </span>
              {message.edited && !message.deleted && (
                <span className="text-[10px] text-fg-faint">(editado)</span>
              )}
              {message.pinned && !message.deleted && (
                <span
                  className="flex items-center gap-0.5 self-center text-[10px] text-fg-faint"
                  title="Mensaje fijado"
                >
                  <Icon name="pin" size={11} />
                  Fijado
                </span>
              )}
              {acceptedAnswer && !message.deleted && (
                <span
                  className="flex items-center gap-0.5 self-center rounded-full bg-success-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-success-300"
                  title="Respuesta destacada por quien inició el hilo"
                >
                  <Icon name="check" size={11} />
                  Respuesta aceptada
                </span>
              )}
            </div>
            {body}
          </div>
        </>
      )}
      {toolbar}

      {isConfirmingDelete && (
        <ConfirmDialog
          confirmLabel="Eliminar"
          description={
            isOwn
              ? 'El mensaje va a quedar como eliminado para todos.'
              : `Es un mensaje de ${name}. Va a quedar como eliminado por un moderador para todos.`
          }
          error={deleteError}
          icon="x"
          onClose={() => setIsConfirmingDelete(false)}
          onConfirm={() => void confirmDelete()}
          pending={isDeleting}
          pendingLabel="Eliminando..."
          title={isOwn ? '¿Eliminar este mensaje?' : '¿Eliminar el mensaje de otra persona?'}
        />
      )}
    </article>
  );
}
