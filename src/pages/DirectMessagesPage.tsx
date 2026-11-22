import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useAuth } from '@discordia/core';

import { DMChat } from '../features/dms/DMChat';
import { DMList } from '../features/dms/DMList';
import { FriendsPanel } from '../features/friends/FriendsPanel';
import { useDirectInbox } from '../features/dms/useDirectInbox';
import { useOpenMyProfile } from '../state/UiContext';
import { DESKTOP_QUERY, useMediaQuery } from '../ui/useMediaQuery';

interface DirectMessagesPageProps {
  /** /friends: la vista de Amigos en lugar de una conversación. */
  view?: 'friends';
}

/**
 * Mensajes directos: bandeja y conversación (en móvil, una a la vez). Sin
 * conversación abierta, en escritorio se ven los Amigos (como la home de Discord);
 * en móvil, la vista de Amigos está en /friends.
 */
export function DirectMessagesPage({ view }: DirectMessagesPageProps = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { conversationId, recipientId } = useParams();
  const inbox = useDirectInbox();
  const openProfile = useOpenMyProfile();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [isListOpen, setIsListOpen] = useState(false);
  const hasChat = Boolean(conversationId || recipientId);
  const showFriends = view === 'friends' || (isDesktop && !hasChat);
  // En móvil la vista de Amigos ocupa la pantalla, como una conversación.
  const hasMain = hasChat || view === 'friends';

  return (
    <div className="relative flex min-h-0 flex-1">
      {(isDesktop || !hasMain || isListOpen) && (
        <DMList
          connectionError={inbox.realtime.connectionError}
          conversations={inbox.conversations}
          drawer={!isDesktop && hasMain}
          error={inbox.error}
          fullWidth={!isDesktop && !hasMain}
          hasMore={inbox.hasMore}
          isConnected={inbox.realtime.isConnected}
          loading={inbox.loading}
          onClose={!isDesktop && hasMain ? () => setIsListOpen(false) : undefined}
          onLoadMore={inbox.loadMore}
          onNavigate={() => setIsListOpen(false)}
          onOpenProfile={openProfile}
          onRetry={inbox.reload}
        />
      )}
      {!isDesktop && hasMain && isListOpen && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-20 animate-scrim-in bg-black/50 backdrop-blur-[2px]"
          onClick={() => setIsListOpen(false)}
        />
      )}
      {hasChat ? (
        <DMChat
          conversationId={conversationId}
          key={conversationId ?? recipientId}
          knownConversationId={
            recipientId && recipientId.toLowerCase() !== user?.id.toLowerCase()
              ? inbox.conversations.find((item) =>
                  item.participantIds.includes(recipientId.toLowerCase()),
                )?.conversationId
              : undefined
          }
          onCreated={inbox.reload}
          onOpenList={() => setIsListOpen(true)}
          realtime={inbox.realtime}
          recipientId={recipientId}
        />
      ) : (
        showFriends && <FriendsPanel onBack={isDesktop ? undefined : () => navigate('/messages')} />
      )}
    </div>
  );
}
