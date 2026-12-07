import { useState } from 'react';
import { NavLink, useMatch } from 'react-router-dom';

import {
  formatCustomStatus,
  useAuth,
  useFriends,
  useUnread,
  useUserPresence,
} from '@discordia/core';
import type {
  DirectConversation,
  PublicUser,
  UserActivity,
  UserPresenceStatus,
} from '@discordia/core';

import { MentionBadge } from '../../components/MentionBadge';
import { friendRequestsLabel, unreadMessagesLabel } from '../../components/mentionCount';
import { directPeerId, directPeerName, useDirectPeerProfiles } from '../../hooks/useDirectPeers';
import { PRESENCE_DISPLAY } from '../../presence/presenceDisplay';
import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { Spinner } from '../../ui/Spinner';
import { TextField } from '../../ui/TextField';
import { SpotifyActivityLine } from '../activity/SpotifyActivity';
import { UserPanel } from '../layout/UserPanel';

interface DMListProps {
  conversations: DirectConversation[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  isConnected: boolean;
  connectionError: string | null;
  onRetry: () => void;
  onLoadMore: () => void;
  onOpenProfile: () => void;
  /** Panel desplegable (móvil con una conversación abierta). */
  drawer?: boolean;
  /** Lista a pantalla completa (móvil sin conversación abierta). */
  fullWidth?: boolean;
  onClose?: () => void;
  onNavigate: () => void;
}

/** Bandeja de mensajes directos con buscador, no leídos y presencia. */
export function DMList({
  conversations,
  loading,
  error,
  hasMore,
  isConnected,
  connectionError,
  onRetry,
  onLoadMore,
  onOpenProfile,
  drawer = false,
  fullWidth = false,
  onClose,
  onNavigate,
}: DMListProps) {
  const { user } = useAuth();
  const toast = useToast();
  const profiles = useDirectPeerProfiles(conversations);
  const peers = conversations.map((item) => directPeerId(item.participantIds, user?.id) ?? '');
  const { presence, activities } = useUserPresence(peers);
  const { directUnreadCount } = useUnread();
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();
  const visible = conversations.filter((conversation) => {
    const peer = directPeerId(conversation.participantIds, user?.id);
    return (
      !normalized ||
      directPeerName(peer ? profiles[peer] : undefined)
        .toLowerCase()
        .includes(normalized)
    );
  });
  const { pendingCount } = useFriends();
  const isFriendsRoute = Boolean(useMatch('/friends'));
  const isMessagesHome = Boolean(useMatch('/messages'));
  const isFriendsHome = isFriendsRoute || (isMessagesHome && !drawer && !fullWidth);
  // TODO(backend): no hay un buscador de usuarios para empezar un MD (sí, por amigos).
  const notAvailable = (message: string) => toast.show(message, { key: 'dm-mock' });

  return (
    <aside
      aria-label="Conversaciones privadas"
      className={cx(
        'flex shrink-0 flex-col border-r border-white/5 bg-surface',
        drawer
          ? 'absolute inset-y-0 left-rail z-30 w-[calc(100%-var(--spacing-rail))] max-w-[340px] animate-drawer-left shadow-2xl'
          : fullWidth
            ? 'flex-1'
            : 'hidden w-sidebar md:flex',
      )}
    >
      <header className="flex h-header shrink-0 items-center gap-3 border-b border-white/5 px-4">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary-500/15 text-primary-300">
          <Icon name="message" />
        </span>
        <span className="flex-1">
          <h1 className="font-bold">Mensajes directos</h1>
          <span className="block text-[11px] text-fg-subtle">Conversaciones privadas</span>
        </span>
        {onClose && <IconButton icon="x" label="Cerrar" onClick={onClose} />}
      </header>
      {!isConnected && (
        <p
          className="border-b border-warning-400/15 bg-warning-500/5 px-4 py-2 text-xs text-warning-300"
          role="status"
        >
          {connectionError ?? 'Conectando mensajes en vivo…'}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <TextField
          className="mb-4"
          compact
          hideLabel
          icon="search"
          label="Buscar conversación"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar conversación"
          type="search"
          value={query}
        />
        {/* Amigos (US Amigos): en escritorio también se ven en /messages sin conversación. */}
        <NavLink
          aria-label={pendingCount > 0 ? `Amigos, ${friendRequestsLabel(pendingCount)}` : 'Amigos'}
          className={cx(
            'mb-4 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition-colors',
            isFriendsHome
              ? 'bg-white/[0.07] text-fg'
              : 'bg-white/[0.03] text-fg-secondary hover:bg-white/5',
          )}
          onClick={onNavigate}
          to="/friends"
        >
          <Icon className="text-fg-subtle" name="users" />
          <span className="flex-1">Amigos</span>
          <MentionBadge count={pendingCount} label={friendRequestsLabel} />
        </NavLink>
        <div className="mb-2 flex items-center justify-between px-2 text-[10px] font-bold tracking-wider text-fg-faint uppercase">
          <span>Mensajes directos — {conversations.length}</span>
          <IconButton
            icon="plus"
            iconSize={16}
            label="Nuevo mensaje"
            onClick={() =>
              notAvailable(
                'Para escribirle a alguien, hacé clic derecho sobre un miembro y elegí «Mandar MD».',
              )
            }
          />
        </div>

        {loading && conversations.length === 0 && (
          <p className="flex items-center gap-2 px-2 py-3 text-sm text-fg-subtle" role="status">
            <Spinner /> Cargando conversaciones…
          </p>
        )}
        {error && (
          <div
            className="grid gap-2 rounded-xl bg-danger-500/5 p-3 text-xs text-danger-300"
            data-error=""
            role="alert"
          >
            <p>{error}</p>
            <Button className="justify-self-start" onClick={onRetry} size="sm" variant="secondary">
              Reintentar
            </Button>
          </div>
        )}
        {!loading && !error && conversations.length === 0 && (
          <p className="px-2 py-3 text-xs leading-5 text-fg-subtle">
            Todavía no tenés conversaciones. Para iniciar una, hacé clic derecho sobre un miembro de
            un servidor y elegí «Mandar MD».
          </p>
        )}

        <nav aria-label="Tus mensajes directos">
          {visible.map((conversation) => {
            const peer = directPeerId(conversation.participantIds, user?.id);
            const profile = peer ? profiles[peer] : undefined;
            return (
              <DMRow
                activity={peer ? activities[peer] : undefined}
                conversation={conversation}
                key={conversation.conversationId}
                onNavigate={onNavigate}
                peerId={peer}
                presence={peer ? (presence[peer] ?? 'offline') : 'offline'}
                profile={profile}
                unreadCount={directUnreadCount(conversation.conversationId)}
              />
            );
          })}
        </nav>
        {normalized && visible.length === 0 && (
          <p className="px-2 py-3 text-xs text-fg-subtle">Ninguna conversación coincide.</p>
        )}
        {hasMore && (
          <Button
            className="mt-2 w-full"
            loading={loading}
            onClick={onLoadMore}
            size="sm"
            variant="secondary"
          >
            Cargar más conversaciones
          </Button>
        )}
      </div>
      <UserPanel onOpenProfile={onOpenProfile} />
    </aside>
  );
}

interface DMRowProps {
  conversation: DirectConversation;
  peerId?: string;
  profile?: PublicUser;
  presence: UserPresenceStatus;
  activity?: UserActivity;
  unreadCount: number;
  onNavigate: () => void;
}

function DMRow({
  conversation,
  peerId,
  profile,
  presence,
  activity,
  unreadCount,
  onNavigate,
}: DMRowProps) {
  const name = directPeerName(profile);
  // La conversación abierta nunca se muestra como sin leer.
  const isOpen = Boolean(useMatch(`/messages/${conversation.conversationId}`));
  const unread = unreadCount > 0 && !isOpen;
  const display = PRESENCE_DISPLAY[presence];
  const status = formatCustomStatus(profile) || display.label;
  return (
    <NavLink
      className={({ isActive }) =>
        cx(
          'mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
          isActive ? 'bg-white/[0.07]' : 'hover:bg-white/5',
        )
      }
      data-unread={unread || undefined}
      onClick={onNavigate}
      to={`/messages/${conversation.conversationId}`}
    >
      <Avatar
        className="rounded-avatar-md"
        id={peerId}
        name={name}
        presence={display.dot}
        size="md"
        src={profile?.avatar_url}
      />
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-sm', unread ? 'font-bold' : 'font-semibold')}>
          {name}
        </span>
        {/* Decorativo: el link se llama como la persona (y el badge suma los no leídos). */}
        {/* Si escucha algo, la actividad reemplaza la línea de estado (como Discord). */}
        {activity ? (
          <SpotifyActivityLine activity={activity} />
        ) : (
          <span aria-hidden="true" className="block truncate text-[11px] text-fg-subtle">
            {status}
          </span>
        )}
      </span>
      <MentionBadge count={unread ? unreadCount : 0} label={unreadMessagesLabel} />
    </NavLink>
  );
}
