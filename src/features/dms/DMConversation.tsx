import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  formatCustomStatus,
  useAuth,
  useDirectConversation,
  useDirectTyping,
  useUnread,
  useUserPresence,
  useUserProfiles,
} from '@discordia/core';
import type { AttachmentFile, DirectMessagesRealtime, Gif, Message } from '@discordia/core';

import { DirectBlockActions } from '../../components/DirectBlockControl';
import { FriendActions } from '../friends/FriendActions';
import { ACK_DEBOUNCE_MS, useDocumentVisible } from '../../hooks/useDocumentVisible';
import { useDirectBlock } from '../../hooks/useDirectBlock';
import { directPeerName } from '../../hooks/useDirectPeers';
import { useVoice } from '../../voice/useVoice';
import { PRESENCE_DISPLAY } from '../../presence/presenceDisplay';
import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { NotificationBell } from '../layout/AppHeader';
import { DirectMessageInput } from '../chat/composer/DirectMessageInput';
import { DMCallPanel } from '../voice/DMCallPanel';
import { MessageList } from '../chat/MessageList';
import { PinnedMessagesModal } from '../pins/PinnedMessagesModal';
import { ForwardMessageModal } from '../forward/ForwardMessageModal';

const NO_CONVERSATION_HINT = 'Enviá un mensaje para poder llamar.';

interface DMConversationProps {
  conversationId?: string;
  recipientId: string;
  onCreated: (id: string) => void;
  realtime: DirectMessagesRealtime;
  /** Móvil: vuelve a la lista de conversaciones. */
  onOpenList: () => void;
}

/** Conversación privada: historial en burbujas, bloqueo y composer. */
export function DMConversation({
  conversationId,
  recipientId,
  onCreated,
  realtime,
  onOpenList,
}: DMConversationProps) {
  const { user } = useAuth();
  const toast = useToast();
  const ids = useMemo(() => [recipientId], [recipientId]);
  const profile = useUserProfiles(ids)[recipientId];
  const { presence } = useUserPresence(ids);
  const presenceStatus = presence[recipientId] ?? 'offline';
  const online = presenceStatus !== 'offline';
  const presenceDisplay = PRESENCE_DISPLAY[presenceStatus];
  const name = directPeerName(profile);
  const block = useDirectBlock(recipientId, user?.id);
  const [restoredDraft, setRestoredDraft] = useState<{ content: string } | null>(null);
  const { markSendUnavailable, reload: reloadBlock } = block;
  const sendBlocked = useCallback(
    (content: string) => {
      markSendUnavailable();
      setRestoredDraft({ content });
    },
    [markSendUnavailable],
  );
  const conversation = useDirectConversation(
    recipientId,
    conversationId,
    onCreated,
    realtime,
    sendBlocked,
  );
  const typing = useDirectTyping(realtime, conversationId);
  const { resetTyping } = typing;
  const { send: sendDirect } = conversation;
  const send = useCallback(
    (content: string, attachments: AttachmentFile[] = []) => {
      resetTyping();
      return sendDirect(content, { attachments });
    },
    [resetTyping, sendDirect],
  );
  const sendGif = useCallback(
    (gif: Gif) => {
      resetTyping();
      return sendDirect('', { gif });
    },
    [resetTyping, sendDirect],
  );
  // En un MD solo puede escribir el otro: siempre es `name`.
  const typingNames = useMemo(
    () => (typing.typingUserIds.includes(recipientId) ? [name] : []),
    [typing.typingUserIds, recipientId, name],
  );
  useEffect(() => {
    if (realtime.syncVersion) reloadBlock();
  }, [realtime.syncVersion, reloadBlock]);

  // Como en ChannelView: abierta no cuenta como sin leer y se marca leída con el
  // messageId del último mensaje cargado, con la pestaña visible.
  const { markDirectRead, setActiveConversation } = useUnread();
  const isVisible = useDocumentVisible();
  const lastMessageId = conversation.messages.at(-1)?.messageId;
  useEffect(() => {
    if (!conversationId) return;
    setActiveConversation(conversationId);
    return () => setActiveConversation(null);
  }, [conversationId, setActiveConversation]);
  useEffect(() => {
    if (!conversationId || !lastMessageId || !isVisible) return;
    const timer = setTimeout(() => markDirectRead(conversationId, lastMessageId), ACK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [conversationId, lastMessageId, isVisible, markDirectRead]);

  const sendingUnavailable = block.canSend === false || block.blocked === true;
  // Fijados (como en Discord): cualquiera de los dos fija y desfija. Fijar deja un
  // aviso en el chat, así que con un bloqueo no se ofrece; desfijar, sí.
  const [isPinsOpen, setIsPinsOpen] = useState(false);
  const [jumpRequest, setJumpRequest] = useState<{ messageId: string; key: number } | null>(null);
  useEffect(() => setIsPinsOpen(false), [conversationId]);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  useEffect(() => setForwardingMessage(null), [conversationId]);
  const participantIds = useMemo(
    () => (user?.id ? [recipientId, user.id] : [recipientId]),
    [recipientId, user?.id],
  );
  const participantProfiles = useUserProfiles(participantIds);
  const canPin = Boolean(conversationId) && !sendingUnavailable;
  // TODO(estilos): el control de bloqueo todavía usa global.css.
  const blockActions = (
    <DirectBlockActions
      actorId={user?.id}
      block={block}
      showDescription={false}
      userId={recipientId}
      userName={name}
    />
  );
  // Llamada privada (1 a 1): de voz, o videollamada (la misma llamada con la camara encendida).
  const voice = useVoice();
  // Sin conversación todavía (chat nuevo) no hay llamada "de este chat": undefined === undefined engañaba.
  const inThisCall = Boolean(conversationId && voice.activeCall?.conversationId === conversationId);
  // Chat nuevo: la conversación se crea al mandar el primer mensaje. Hasta entonces el botón
  // se ve apagado pero responde, avisando que hay que escribir primero (no queda mudo).
  const noConversation = !conversationId;
  const callDisabled =
    sendingUnavailable || voice.activeCall !== null || voice.status === 'connecting';
  const startCall = (video = false) => {
    if (!conversationId) {
      toast.show(NO_CONVERSATION_HINT, { key: 'dm-call' });
      return;
    }
    const callPeer = { id: recipientId, name, avatarUrl: profile?.avatar_url ?? null };
    void (video
      ? voice.startCall(conversationId, callPeer, { video: true })
      : voice.startCall(conversationId, callPeer));
  };

  return (
    <section
      aria-label={`Conversación con ${name}`}
      className="flex min-w-0 flex-1 flex-col bg-surface"
    >
      <header className="z-10 flex h-header shrink-0 items-center gap-3 border-b border-white/5 bg-surface-header/95 px-4 backdrop-blur-xl">
        <IconButton
          className="rotate-90 md:hidden"
          icon="chevron"
          label="Conversaciones"
          onClick={onOpenList}
        />
        <Avatar
          id={recipientId}
          name={name}
          presence={presenceDisplay.dot}
          size="sm"
          src={profile?.avatar_url}
        />
        <span className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold">{name}</h2>
          <span
            className={
              presenceStatus === 'online'
                ? 'block text-[10px] text-success-400'
                : 'block text-[10px] text-fg-subtle'
            }
          >
            {online ? presenceDisplay.label : 'Conversación privada'}
          </span>
        </span>
        <IconButton
          aria-disabled={noConversation || undefined}
          className={noConversation ? 'opacity-50' : undefined}
          disabled={callDisabled}
          icon="phone"
          label={inThisCall ? 'Llamada en curso' : 'Llamar'}
          onClick={() => startCall()}
          title={noConversation ? NO_CONVERSATION_HINT : undefined}
          variant="soft"
        />
        <IconButton
          aria-disabled={noConversation || undefined}
          className={noConversation ? 'opacity-50' : undefined}
          disabled={noConversation}
          icon="pin"
          label="Mensajes fijados"
          onClick={() => setIsPinsOpen(true)}
          variant="soft"
        />
        <IconButton
          aria-disabled={noConversation || undefined}
          className={noConversation ? 'opacity-50' : undefined}
          disabled={callDisabled}
          icon="video"
          label="Videollamada"
          onClick={() => startCall(true)}
          title={noConversation ? NO_CONVERSATION_HINT : undefined}
          variant="soft"
        />
        {block.canSend && (
          <FriendActions
            isBot={profile?.is_bot}
            userId={recipientId}
            userName={name}
            variant="icon"
          />
        )}
        {!block.blocked && blockActions}
        <NotificationBell />
      </header>

      <DMCallPanel conversationId={conversationId} />

      {conversation.syncError && (
        <div
          className="flex items-center justify-between gap-3 bg-danger-500/5 px-4 py-2 text-xs text-danger-300"
          data-error=""
          role="alert"
        >
          <p>{conversation.syncError}</p>
          <Button
            onClick={() => void conversation.reload().catch(() => {})}
            size="sm"
            variant="secondary"
          >
            Reintentar historial
          </Button>
        </div>
      )}

      <MessageList
        conversation={conversation}
        currentUserId={user?.id ?? null}
        disableRetries={block.canSend !== true || block.busy}
        emptyDescription="Enviá el primer mensaje para comenzar esta conversación privada."
        key={conversationId ?? recipientId}
        jumpRequest={jumpRequest}
        onOpenPins={conversationId ? () => setIsPinsOpen(true) : undefined}
        onTogglePin={
          canPin
            ? (message) =>
                message.pinned
                  ? conversation.unpin!(message.messageId)
                  : conversation.pin!(message.messageId)
            : undefined
        }
        pinScope="este chat"
        onForward={conversationId ? setForwardingMessage : undefined}
        variant="bubble"
        welcome={
          <div className="mb-10">
            <Avatar
              className="animate-pop"
              id={recipientId}
              name={name}
              size="xl"
              src={profile?.avatar_url}
            />
            <p className="mt-4 text-2xl font-extrabold">{name}</p>
            <p className="mt-1 text-sm text-fg-subtle">
              Este es el comienzo de tu conversación con {name}.
              {formatCustomStatus(profile) && ` ${formatCustomStatus(profile)}`}
            </p>
          </div>
        }
      />

      {sendingUnavailable && (
        <div
          className="mx-4 mb-2 grid animate-enter gap-1 rounded-2xl border border-danger-400/20 bg-danger-500/5 p-3 text-sm"
          role="status"
        >
          <strong className="flex items-center gap-2 text-danger-300">
            <Icon name={block.blocked ? 'shield' : 'ban'} size={18} />
            {block.blocked ? 'Bloqueaste a este usuario' : 'No se puede enviar el mensaje'}
          </strong>
          <p className="text-xs text-fg-subtle">
            {block.blocked
              ? 'No pueden intercambiar mensajes directos.'
              : 'Este usuario no está disponible para recibir tus mensajes directos.'}
          </p>
          {block.blocked && blockActions}
        </div>
      )}

      <DirectMessageInput
        // Se puede escribir y enviar mientras cargan el historial y el estado de
        // bloqueo: el servidor rechaza un MD bloqueado y el texto vuelve al campo.
        disabled={
          Boolean(conversation.error) ||
          block.canSend === false ||
          block.blocked === true ||
          (block.error !== null && block.canSend !== true)
        }
        disabledPlaceholder={sendingUnavailable ? 'No podés enviar mensajes' : undefined}
        onSend={send}
        onSendGif={sendGif}
        onTyping={typing.notifyTyping}
        recipientName={name}
        typingNames={typingNames}
        restoredDraft={restoredDraft}
      />

      {forwardingMessage && conversationId && (
        <ForwardMessageModal
          message={forwardingMessage}
          onClose={() => setForwardingMessage(null)}
          origin={{ kind: 'dm', conversationId }}
        />
      )}

      {isPinsOpen && conversation.loadPins && (
        <PinnedMessagesModal
          currentUserId={user?.id ?? null}
          loadPins={conversation.loadPins}
          onClose={() => setIsPinsOpen(false)}
          onJump={(messageId) => setJumpRequest({ messageId, key: Date.now() })}
          onUnpin={conversationId ? conversation.unpin : undefined}
          pins={conversation.pins ?? null}
          profiles={participantProfiles}
          roleNames={{}}
          scopeLabel="este chat"
        />
      )}
    </section>
  );
}
