import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  ApiError,
  directMessagesApi,
  getUserErrorMessage,
  useAuth,
  useDirectConversation,
  useUnread,
  useUserProfiles,
} from '@discordia/core';
import type { DirectConversation, DirectEvent, DirectMessagesRealtime } from '@discordia/core';
import { DirectMessageComposer } from '../components/messaging/DirectMessageComposer';
import { MessageList } from '../components/messaging/MessageList';
import { UserProfileMenu } from '../components/UserProfileMenu';
import { DirectBlockActions } from '../components/DirectBlockControl';
import { DirectAvatar } from '../components/DirectAvatar';
import { LogoutButton } from '../components/LogoutButton';
import { MentionBadge } from '../components/MentionBadge';
import { unreadMessagesLabel } from '../components/mentionCount';
import { ACK_DEBOUNCE_MS, useDocumentVisible } from '../hooks/useDocumentVisible';
import { useDirectBlock } from '../hooks/useDirectBlock';
import { directPeerId, directPeerName, useDirectPeerProfiles } from '../hooks/useDirectPeers';
import { useSessionDirectMessagesRealtime } from '../hooks/useSessionDirectMessagesRealtime';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function DirectMessagesPage() {
  const { user } = useAuth();
  const { conversationId, recipientId } = useParams();
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const profiles = useDirectPeerProfiles(conversations);
  const { directUnreadCount } = useUnread();

  const load = useCallback(async (cursor?: string) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const page = await directMessagesApi.list(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setConversations((current) => [
        ...current,
        ...page.items.filter(
          (item) => !current.some((known) => known.conversationId === item.conversationId),
        ),
      ]);
      setNextCursor(page.nextCursor);
    } catch (loadError) {
      if (!controller.signal.aborted)
        setError(getUserErrorMessage(loadError, 'No se pudieron cargar tus conversaciones.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  const reloadInbox = useCallback(() => {
    void load();
  }, [load]);
  useEffect(() => {
    setConversations([]);
    void load();
    return () => controllerRef.current?.abort();
  }, [load, user?.id]);
  const eventReceived = useCallback((event: DirectEvent) => {
    setConversations((current) => [
      event.conversation,
      ...current.filter((item) => item.conversationId !== event.conversation.conversationId),
    ]);
  }, []);
  const realtime = useSessionDirectMessagesRealtime();
  const { subscribe } = realtime;
  useEffect(() => subscribe(eventReceived), [subscribe, eventReceived]);
  useEffect(() => {
    if (realtime.syncVersion) void load();
  }, [realtime.syncVersion, load]);

  return (
    <div className="direct-messages-page">
      <aside className="direct-inbox" aria-label="Conversaciones privadas">
        <header className="direct-inbox-heading">
          <h1>Mensajes directos</h1>
          {!realtime.isConnected && (
            <p className="direct-connection-status" role="status">
              {realtime.connectionError ?? 'Conectando mensajes en vivo…'}
            </p>
          )}
        </header>
        <div className="direct-inbox-scroll">
          {loading && <p role="status">Cargando conversaciones…</p>}
          {error && (
            <div className="direct-error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => void load()}>
                Reintentar
              </button>
            </div>
          )}
          {!loading && !error && conversations.length === 0 && (
            <p className="direct-empty">
              Todavía no tenés conversaciones. Para iniciar una, hacé clic derecho sobre un miembro
              de un servidor y elegí «Mandar MD».
            </p>
          )}
          <nav aria-label="Tus mensajes directos">
            {conversations.map((conversation) => {
              const peer = directPeerId(conversation.participantIds, user?.id);
              const profile = peer ? profiles[peer] : undefined;
              // La conversación abierta nunca se muestra como sin leer.
              const unreadCount = directUnreadCount(conversation.conversationId);
              return (
                <NavLink
                  className={({ isActive }) =>
                    `direct-conversation-link${
                      isActive ? ' selected' : unreadCount > 0 ? ' unread' : ''
                    }`
                  }
                  key={conversation.conversationId}
                  to={`/messages/${conversation.conversationId}`}
                >
                  {({ isActive }) => (
                    <>
                      <DirectAvatar profile={profile} />
                      <span className="direct-conversation-name">{directPeerName(profile)}</span>
                      <MentionBadge
                        className="direct-unread-badge"
                        count={isActive ? 0 : unreadCount}
                        label={unreadMessagesLabel}
                      />
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
          {nextCursor && (
            <button
              className="secondary-button"
              type="button"
              disabled={loading}
              onClick={() => void load(nextCursor)}
            >
              Cargar más conversaciones
            </button>
          )}
        </div>
        <div className="user-panel">
          <UserProfileMenu />
          <LogoutButton />
        </div>
      </aside>
      {conversationId || recipientId ? (
        <DirectChat
          key={conversationId ?? recipientId}
          conversationId={conversationId}
          recipientId={recipientId}
          onCreated={reloadInbox}
          realtime={realtime}
          knownConversationId={
            recipientId && recipientId.toLowerCase() !== user?.id.toLowerCase()
              ? conversations.find((item) =>
                  item.participantIds.includes(recipientId.toLowerCase()),
                )?.conversationId
              : undefined
          }
        />
      ) : (
        <section className="direct-chat-empty">
          <span className="direct-empty-icon" aria-hidden="true">
            @
          </span>
          <h2>Tus conversaciones privadas</h2>
          <p>
            Seleccioná una conversación o hacé clic derecho sobre un miembro de un servidor y elegí
            «Mandar MD».
          </p>
        </section>
      )}
    </div>
  );
}

function DirectChat({
  conversationId,
  recipientId,
  onCreated,
  realtime,
  knownConversationId,
}: {
  conversationId?: string;
  recipientId?: string;
  onCreated: () => void;
  realtime: DirectMessagesRealtime;
  knownConversationId?: string;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [peer, setPeer] = useState<string | null>(null);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPeer(null);
    setError(null);
    setExistingId(null);
    void (async () => {
      if (!user || !UUID.test(conversationId ?? recipientId ?? ''))
        throw new Error('La conversación no es válida.');
      if (conversationId) {
        const conversation = await directMessagesApi.getConversation(
          conversationId,
          controller.signal,
        );
        if (!conversation.participantIds.includes(user.id))
          throw new Error('No tenés acceso a esta conversación.');
        if (!controller.signal.aborted)
          setPeer(conversation.participantIds.find((id) => id !== user.id)!);
      } else if (recipientId) {
        if (recipientId.toLowerCase() === user.id.toLowerCase())
          throw new Error('Elegí otro usuario para iniciar una conversación.');
        // Opening a member must resume any existing conversation, even if its
        // entry is on a later inbox page. No conversation is created until send.
        let cursor: string | undefined;
        const seen = new Set<string>();
        do {
          const page = await directMessagesApi.list(cursor, controller.signal);
          if (controller.signal.aborted) return;
          const existing = page.items.find((item) => item.participantIds.includes(recipientId));
          if (existing) {
            setExistingId(existing.conversationId);
            return;
          }
          cursor = page.nextCursor ?? undefined;
          if (cursor && seen.has(cursor))
            throw new Error('No se pudieron cargar las conversaciones.');
          if (cursor) seen.add(cursor);
        } while (cursor);
        if (!controller.signal.aborted) setPeer(recipientId.toLowerCase());
      }
    })().catch((loadError: unknown) => {
      if (!controller.signal.aborted)
        setError(
          loadError instanceof Error && !(loadError instanceof ApiError)
            ? loadError.message
            : getUserErrorMessage(loadError, 'No se pudo abrir esta conversación.'),
        );
    });
    return () => controller.abort();
  }, [conversationId, recipientId, user, reloadKey]);

  const created = useCallback(
    (id: string) => {
      onCreated();
      navigate(`/messages/${id}`, { replace: true });
    },
    [onCreated, navigate],
  );

  if (recipientId && knownConversationId)
    return <Navigate to={`/messages/${knownConversationId}`} replace />;
  if (error)
    return (
      <section className="direct-chat-empty" role="alert">
        <h2>No se pudo abrir el chat</h2>
        <p>{error}</p>
        <button
          className="secondary-button"
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
        >
          Reintentar
        </button>
      </section>
    );
  if (existingId) return <Navigate to={`/messages/${existingId}`} replace />;
  if (!peer)
    return (
      <section className="direct-chat-empty" role="status">
        Abriendo conversación…
      </section>
    );
  return (
    <DirectConversationView
      conversationId={conversationId}
      recipientId={peer}
      onCreated={created}
      realtime={realtime}
    />
  );
}

function DirectConversationView({
  conversationId,
  recipientId,
  onCreated,
  realtime,
}: {
  conversationId?: string;
  recipientId: string;
  onCreated: (id: string) => void;
  realtime: DirectMessagesRealtime;
}) {
  const { user } = useAuth();
  const profiles = useUserProfiles([recipientId]);
  const name = directPeerName(profiles[recipientId]);
  const block = useDirectBlock(recipientId, user?.id);
  const [restoredDraft, setRestoredDraft] = useState<{ content: string } | null>(null);
  const { markSendUnavailable } = block;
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
  const { reload } = block;
  useEffect(() => {
    if (realtime.syncVersion) reload();
  }, [realtime.syncVersion, reload]);

  // Como en ChannelView: mientras está abierta, la conversación no cuenta como
  // sin leer y se marca leída con el messageId del último mensaje cargado (nunca
  // el reloj del cliente), con la pestaña visible y el mismo debounce. Una
  // conversación nueva (sin id todavía) no tiene nada que marcar.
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
  const actions = (
    <DirectBlockActions
      userId={recipientId}
      actorId={user?.id}
      userName={name}
      block={block}
      showDescription={false}
    />
  );
  return (
    <section className="message-view direct-chat" aria-label={`Conversación con ${name}`}>
      <header className="message-view-header">
        <div className="channel-heading">
          <strong>{name}</strong>
          <span className="channel-topic">Conversación privada</span>
        </div>
        {!block.blocked && actions}
      </header>
      {conversation.syncError && (
        <div className="direct-error" role="alert">
          <p>{conversation.syncError}</p>
          <button type="button" onClick={() => void conversation.reload().catch(() => {})}>
            Reintentar historial
          </button>
        </div>
      )}
      <MessageList
        conversation={conversation}
        currentUserId={user?.id ?? null}
        disableRetries={block.canSend !== true || block.busy}
        emptyDescription="Enviá el primer mensaje para comenzar esta conversación privada."
      />
      {sendingUnavailable && (
        <div className="direct-block-notice" role="status">
          <strong>
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              {block.blocked ? (
                <path d="M12 3 20 7v5c0 5-8 9-8 9s-8-4-8-9V7l8-4Z" />
              ) : (
                <>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v6m0 3v1" />
                </>
              )}
            </svg>
            {block.blocked ? 'Bloqueaste a este usuario' : 'No se puede enviar el mensaje'}
          </strong>
          <p>
            {block.blocked
              ? 'No pueden intercambiar mensajes directos.'
              : 'Este usuario no está disponible para recibir tus mensajes directos.'}
          </p>
          {block.blocked && actions}
        </div>
      )}
      <DirectMessageComposer
        channelName={undefined}
        recipientName={name}
        onSend={conversation.send}
        restoredDraft={restoredDraft}
        disabled={
          conversation.isLoading ||
          Boolean(conversation.error) ||
          block.canSend !== true ||
          block.busy
        }
        disabledPlaceholder={sendingUnavailable ? 'No podés enviar mensajes' : undefined}
      />
    </section>
  );
}
