import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  canManageMessages,
  findBotMember,
  getStoredSession,
  myTimeoutBlockedAttemptNotice,
  myTimeoutComposerNotice,
  myTimeoutNotice,
  reportMemberTimedOut,
  useAuth,
  useChannelRealtime,
  useMyMemberTimeout,
  useServerMembers,
  useServerPermissions,
  useServerRoles,
  useUnread,
  useUserProfiles,
} from '@discordia/core';
import type {
  AttachmentFile,
  Channel,
  Gif,
  MentionCandidate,
  Message,
  MessageReply,
  RoleMentionCandidate,
} from '@discordia/core';

import { ReportModal } from '../../components/ReportModal';
import { ForwardMessageModal } from '../forward/ForwardMessageModal';
import { useChannelReadRefresh } from '../../hooks/useChannelReadRefresh';
import { useDelayedFlag } from '../../hooks/useDelayedFlag';
import { ACK_DEBOUNCE_MS, useDocumentVisible } from '../../hooks/useDocumentVisible';
import { useToast } from '../../state/ToastContext';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { PinnedMessagesModal } from '../pins/PinnedMessagesModal';
import { CreatePollModal } from '../polls/CreatePollModal';
import { ChannelWelcome } from './ChannelWelcome';
import { MessageInput } from './composer/MessageInput';
import type { ChannelSystemEvent, MessageThreadLink } from './systemEvents';
import { MessageList } from './MessageList';

export { ACK_DEBOUNCE_MS };

/** Un solo aviso de "estás aislado" a la vez, aunque toque varias veces seguidas. */
export const MEMBER_TIMEOUT_TOAST_KEY = 'member-timeout-blocked';

/** Cuánto tiene que durar la desconexión del socket para mostrar "Reconectando…". */
export const CONNECTION_BANNER_DELAY_MS = 1500;

interface ChannelViewProps {
  channelId: string;
  initialMessageId?: string;
  /** Abrir el canal alrededor de un mensaje que no está cargado (cita de una respuesta). */
  onOpenMessage?: (messageId: string) => void;
  channel?: Channel;
  serverId?: string;
  /** Para el modal de reporte: "los moderadores de {serverName}". */
  serverName?: string;
  onAccessDenied?: () => void;
  permissionsRevision?: number;
  permissionsUnavailable?: boolean;
  reloadPermissions?: (afterDenial?: boolean) => Promise<boolean>;
  /** Crear un hilo a partir de un mensaje (solo canales de texto). */
  onCreateThread?: (message: Message) => void;
  /** Hilos del canal, para el acceso rápido del encabezado. */
  threadCount?: number;
  onOpenThreads?: () => void;
  /** Avisos del sistema de hilos, intercalados con los mensajes. */
  systemEvents?: readonly ChannelSystemEvent[];
  /** Hilos creados a partir de un mensaje, por id del mensaje original. */
  messageThreads?: Readonly<Record<string, MessageThreadLink>>;
  /** Hilos resueltos: mensaje destacado como respuesta (con acceso rápido arriba). */
  acceptedAnswerId?: string | null;
  /** Hilos, solo quien lo inició: destacar o quitar un mensaje como respuesta. */
  onToggleAcceptedAnswer?: (message: Message) => void;
}

/** Discard permission/draft state across channels, actors and authentication sessions. */
export function ChannelView(props: ChannelViewProps) {
  const { user, accessToken } = useAuth();
  // Users keeps the refresh token stable on renewal; an access-token refresh is not a new login.
  const session = getStoredSession();
  const sessionKey = session?.user.id === user?.id ? session?.refresh_token : accessToken;
  const identity = useRef({ userId: user?.id, sessionKey, generation: 0 });
  if (identity.current.userId !== user?.id || identity.current.sessionKey !== sessionKey) {
    identity.current = {
      userId: user?.id,
      sessionKey,
      generation: identity.current.generation + 1,
    };
  }
  return (
    <ScopedChannelView
      {...props}
      key={`${props.serverId ?? ''}:${props.channelId}:${identity.current.generation}`}
    />
  );
}

function ScopedChannelView({
  channelId,
  initialMessageId,
  onOpenMessage,
  channel,
  serverId,
  serverName,
  onAccessDenied,
  permissionsRevision,
  permissionsUnavailable = false,
  reloadPermissions,
  onCreateThread,
  threadCount = 0,
  onOpenThreads,
  systemEvents,
  messageThreads,
  acceptedAnswerId = null,
  onToggleAcceptedAnswer,
}: ChannelViewProps) {
  const { user } = useAuth();
  const [denial, setDenial] = useState<{ revision: number | undefined } | null>(null);
  const sendDenied =
    denial !== null &&
    (permissionsRevision === undefined ||
      denial.revision === undefined ||
      permissionsRevision <= denial.revision);
  const [readDenied, setReadDenied] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState<{ content: string } | null>(null);
  const handleReadForbidden = () => {
    setReadDenied(true);
    onAccessDenied?.();
  };
  const readRefresh = useChannelReadRefresh(channelId, handleReadForbidden, reloadPermissions);
  // Aislamiento temporal propio: lo decide servers; se recarga solo al vencer, con el
  // evento del socket y con el 403 member_timed_out de messaging.
  const timeoutServerId = serverId ?? channel?.serverId;
  const myTimeout = useMyMemberTimeout(timeoutServerId);
  const timeoutNotice =
    myTimeout.isTimedOut && myTimeout.timedOutUntil
      ? myTimeoutNotice(myTimeout.timedOutUntil)
      : null;
  // Barra de mensajes del aislado: el texto con la hora en amarillo y, al intentar
  // escribir, un aviso (siempre el mismo toast: un `key` fijo lo reemplaza y no apila).
  const toast = useToast();
  const timeoutUntil = myTimeout.isTimedOut ? myTimeout.timedOutUntil : null;
  const composerTimeoutNotice = timeoutUntil
    ? {
        text: myTimeoutComposerNotice(timeoutUntil),
        onAttempt: () =>
          toast.show(myTimeoutBlockedAttemptNotice(timeoutUntil), {
            key: MEMBER_TIMEOUT_TOAST_KEY,
          }),
      }
    : null;
  const hasSendPermission =
    channel?.id === channelId &&
    (!serverId || channel.serverId === serverId) &&
    channel.effectivePermissions?.includes('SEND_MESSAGES') === true;
  const conversation = useChannelRealtime(readDenied ? undefined : channelId, {
    initialMessageId,
    canSend:
      hasSendPermission &&
      !sendDenied &&
      !readDenied &&
      !permissionsUnavailable &&
      !readRefresh.error,
    permissionsRevision,
    onReadForbidden: handleReadForbidden,
    onMemberTimedOut: (until) => {
      if (timeoutServerId) reportMemberTimedOut(timeoutServerId, until);
    },
    onSendForbidden: (content) => {
      setDenial({ revision: permissionsRevision });
      setRestoredDraft({ content });
      // A send 403 does not distinguish loss of VIEW from loss of SEND.
      void readRefresh.refresh(true);
    },
  });
  // Al entrar a un canal (o ante un corte de red de un instante) el socket tarda unos
  // milisegundos en conectar: el aviso solo aparece si la desconexión se sostiene.
  const showConnectionBanner = useDelayedFlag(
    !conversation.isConnected,
    CONNECTION_BANNER_DELAY_MS,
  );
  const currentUserId = user?.id ?? null;
  const [reportingMessage, setReportingMessage] = useState<Message | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [isCreatingPoll, setIsCreatingPoll] = useState(false);
  const [isPinsOpen, setIsPinsOpen] = useState(false);
  const [jumpRequest, setJumpRequest] = useState<{ messageId: string; key: number } | null>(null);
  // Cambiar de canal cierra el formulario: la encuesta es del canal donde se abrió.
  useEffect(() => {
    setIsCreatingPoll(false);
    setIsPinsOpen(false);
  }, [channelId]);
  const { markChannelRead, setActiveChannel } = useUnread();
  const isVisible = useDocumentVisible();
  const { lastMessageId } = conversation;
  const readMessageId = initialMessageId
    ? conversation.messages.some((message) => message.messageId === initialMessageId)
      ? initialMessageId
      : null
    : lastMessageId;

  // Mientras está abierto, el canal no se muestra como sin leer y su actividad
  // en vivo no lo marca: lo marca leído el ack de abajo.
  useEffect(() => {
    setActiveChannel(readDenied ? null : channelId);
    return () => setActiveChannel(null);
  }, [channelId, readDenied, setActiveChannel]);

  // Desde búsqueda se confirma solo el resultado, no los mensajes posteriores.
  // En la vista normal se confirma el último mensaje cargado.
  useEffect(() => {
    if (!readMessageId || !isVisible || readDenied) return;
    const timer = setTimeout(() => markChannelRead(channelId, readMessageId), ACK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [channelId, readMessageId, isVisible, markChannelRead, readDenied]);

  // Lo que sí impide enviar. Mientras carga el historial se puede escribir y
  // enviar: useChannelConversation encola el envío y lo manda al terminar.
  const sendingBlocked =
    !hasSendPermission ||
    permissionsUnavailable ||
    sendDenied ||
    Boolean(conversation.error) ||
    Boolean(readRefresh.error);
  const sendingUnavailable = sendingBlocked || conversation.isLoading;
  const composerDisabled = sendingBlocked || timeoutNotice !== null;
  // Fijados (como en Discord): los ve cualquiera que lee el canal; fijar y desfijar
  // requiere PIN_MESSAGES (servers lo calcula por canal; un aislado no lo tiene).
  const supportsPins = channel?.type === 'TEXT' || channel?.type === 'THREAD';
  const canPin =
    supportsPins &&
    channel?.id === channelId &&
    channel.effectivePermissions?.includes('PIN_MESSAGES') === true &&
    !permissionsUnavailable &&
    timeoutNotice === null;
  // Eliminar mensajes ajenos (MANAGE_MESSAGES). Un moderador aislado lo conserva.
  const canModerateMessages =
    channel?.id === channelId &&
    canManageMessages(channel.effectivePermissions) &&
    !permissionsUnavailable;
  const pinnedCount = conversation.pins?.length ?? null;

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
        name: profiles[member.userId]?.name?.trim() || 'Usuario desconocido',
        avatarUrl: profiles[member.userId]?.avatar_url ?? null,
      })),
    [members, profiles],
  );
  // "Está escribiendo…": nombres de los que avisaron (los miembros ya están cargados).
  const typingNames = useMemo(
    () => conversation.typingUserIds.map((id) => profiles[id]?.name ?? 'Alguien'),
    [conversation.typingUserIds, profiles],
  );
  // Responder (como Discord): el mensaje elegido y si se menciona a su autor.
  const [replying, setReplying] = useState<{ message: Message; mentionReplied: boolean } | null>(
    null,
  );
  // Cambiar de canal descarta la respuesta en curso.
  useEffect(() => setReplying(null), [channelId]);
  // Si el original se borra mientras se escribe, ya no se puede responder.
  const replyTarget = replying
    ? conversation.messages.find((message) => message.messageId === replying.message.messageId)
    : undefined;
  const replyingTo =
    replying && replyTarget && !replyTarget.deleted
      ? {
          messageId: replyTarget.messageId,
          authorName: profiles[replyTarget.authorId]?.name?.trim() || 'Usuario desconocido',
          canMention: replyTarget.authorId !== currentUserId,
          mentionReplied: replying.mentionReplied,
        }
      : null;
  const sendWithReply = (content: string, attachments: AttachmentFile[] = [], gif?: Gif) => {
    if (!replyingTo || !replyTarget) return conversation.send(content, { attachments, gif });
    const replyTo: MessageReply = {
      messageId: replyTarget.messageId,
      authorId: replyTarget.authorId,
      content: replyTarget.content,
      mentions: replyTarget.mentions,
      deleted: false,
    };
    setReplying(null);
    return conversation.send(content, {
      attachments,
      gif,
      replyTo,
      mentionReplied: replyingTo.canMention && replyingTo.mentionReplied,
    });
  };

  // Si el bot de música es miembro, el composer sugiere sus comandos al escribir `!`.
  const commandBot = useMemo(() => findBotMember(memberIds, profiles), [memberIds, profiles]);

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

  if (readDenied)
    return (
      <p className="p-8 text-center text-sm text-fg-subtle" role="status">
        No tenés permiso para ver este canal.
      </p>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {initialMessageId && serverId && (
        <div className="flex items-center justify-between border-b border-white/5 px-4 py-2 text-xs text-fg-muted">
          <span>Viendo un mensaje encontrado</span>
          <Link
            className="font-semibold text-primary-300"
            to={`/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`}
          >
            Volver al presente
          </Link>
        </div>
      )}
      {showConnectionBanner && (
        <div
          className="flex shrink-0 animate-enter items-center gap-2 border-b border-warning-400/15 bg-warning-500/5 px-4 py-2 text-xs text-warning-300"
          role="status"
          title={conversation.connectionError ?? undefined}
        >
          <Spinner className="h-3 w-3" />
          {conversation.connectionError
            ? `Sin conexión en vivo: ${conversation.connectionError}`
            : 'Reconectando el canal en vivo…'}
        </div>
      )}

      {acceptedAnswerId && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-success-400/15 bg-success-500/5 px-4 py-1.5 text-xs text-success-300">
          <span className="flex items-center gap-1.5">
            <Icon name="check" size={14} />
            Resuelto: hay una respuesta destacada
          </span>
          <Button
            onClick={() => setJumpRequest({ messageId: acceptedAnswerId, key: Date.now() })}
            size="sm"
            variant="secondary"
          >
            Ver respuesta
          </Button>
        </div>
      )}

      {(onOpenThreads || supportsPins) && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/5 bg-white/[0.015] px-4 py-1.5">
          <span className="flex items-center gap-2 text-xs text-fg-subtle">
            {onOpenThreads && (
              <>
                <Icon name="thread" size={14} />
                Conversaciones del canal
              </>
            )}
          </span>
          <span className="flex items-center gap-2">
            {supportsPins && (
              <Button onClick={() => setIsPinsOpen(true)} size="sm" variant="secondary">
                <Icon name="pin" size={14} />
                Fijados{pinnedCount ? ` (${pinnedCount})` : ''}
              </Button>
            )}
            {onOpenThreads && (
              <Button onClick={onOpenThreads} size="sm" variant="secondary">
                Hilos{threadCount > 0 ? ` (${threadCount})` : ''}
              </Button>
            )}
          </span>
        </div>
      )}

      <MessageList
        conversation={conversation}
        currentUserId={currentUserId}
        disableRetries={sendingUnavailable}
        focusMessageId={initialMessageId}
        key={channelId}
        onCreateThread={composerDisabled ? undefined : onCreateThread}
        onTogglePin={
          canPin
            ? (message) =>
                message.pinned
                  ? conversation.unpin(message.messageId)
                  : conversation.pin(message.messageId)
            : undefined
        }
        jumpRequest={jumpRequest}
        onOpenPins={supportsPins ? () => setIsPinsOpen(true) : undefined}
        messageThreads={messageThreads}
        acceptedAnswerId={acceptedAnswerId}
        onToggleAcceptedAnswer={onToggleAcceptedAnswer}
        systemEvents={systemEvents}
        onJumpToMessage={onOpenMessage}
        onReply={
          composerDisabled ? undefined : (message) => setReplying({ message, mentionReplied: true })
        }
        onReport={serverId ? setReportingMessage : undefined}
        onForward={setForwardingMessage}
        onVotePoll={conversation.votePoll}
        onEndPoll={conversation.endPoll}
        replyingToId={replyingTo?.messageId ?? null}
        restrictedNotice={timeoutNotice}
        canManageMessages={canModerateMessages}
        roleNames={roleNames}
        welcome={channel && <ChannelWelcome channel={channel} />}
      />

      {isCreatingPoll && (
        <CreatePollModal
          onClose={() => setIsCreatingPoll(false)}
          onCreate={conversation.createPoll}
        />
      )}

      {isPinsOpen && (
        <PinnedMessagesModal
          channelName={channel?.name}
          currentUserId={currentUserId}
          loadPins={conversation.loadPins}
          onClose={() => setIsPinsOpen(false)}
          onJump={(messageId) => setJumpRequest({ messageId, key: Date.now() })}
          onUnpin={canPin ? conversation.unpin : undefined}
          pins={conversation.pins}
          profiles={profiles}
          roleNames={roleNames}
        />
      )}

      {forwardingMessage && (
        <ForwardMessageModal
          message={forwardingMessage}
          onClose={() => setForwardingMessage(null)}
          origin={{ kind: 'channel', channelId }}
        />
      )}

      {reportingMessage && serverId && (
        <ReportModal
          onClose={() => setReportingMessage(null)}
          serverId={serverId}
          serverName={serverName ?? 'este servidor'}
          target={{
            targetType: 'MESSAGE',
            messageId: reportingMessage.messageId,
            authorId: reportingMessage.authorId,
            content: reportingMessage.content,
          }}
        />
      )}

      {readRefresh.error && (
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-t border-danger-400/15 bg-danger-500/5 px-4 py-2 text-xs text-danger-300"
          role="alert"
        >
          <span>{readRefresh.error}</span>
          <Button onClick={() => void readRefresh.refresh()} size="sm" variant="secondary">
            Reintentar comprobación
          </Button>
        </div>
      )}

      <MessageInput
        channelName={channel?.name}
        disabled={composerDisabled}
        blockedNotice={composerTimeoutNotice}
        disabledPlaceholder={
          sendDenied || !hasSendPermission
            ? channel?.name
              ? `No podés enviar mensajes en #${channel.name}`
              : 'No podés enviar mensajes en este canal'
            : undefined
        }
        disabledReason={
          sendDenied || !hasSendPermission
            ? 'No tenés permiso para enviar mensajes en este canal'
            : sendingBlocked
              ? 'El envío está deshabilitado hasta comprobar el acceso al canal.'
              : undefined
        }
        restoredDraft={restoredDraft}
        canMentionEveryone={canMentionEveryone}
        commandBot={commandBot}
        mentionCandidates={mentionCandidates}
        onCancelReply={() => setReplying(null)}
        onCreatePoll={composerDisabled ? undefined : () => setIsCreatingPoll(true)}
        onSend={sendWithReply}
        onSendGif={(gif) => sendWithReply('', [], gif)}
        onTyping={conversation.notifyTyping}
        typingNames={typingNames}
        onToggleMentionReplied={() =>
          setReplying((current) =>
            current ? { ...current, mentionReplied: !current.mentionReplied } : current,
          )
        }
        replyingTo={replyingTo}
        roleCandidates={roleCandidates}
      />
    </div>
  );
}
