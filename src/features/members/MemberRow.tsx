import type { KeyboardEvent, MouseEvent } from 'react';

import { formatCustomStatus, memberTimeoutLabel } from '@discordia/core';
import type { PublicUser, ServerMember, UserActivity, UserPresenceStatus } from '@discordia/core';

import { SpotifyActivityLine } from '../activity/SpotifyActivity';
import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { PremiumBadge } from '../premium/PremiumBadge';

const PRESENCE: Record<UserPresenceStatus, { dot: Presence; label: string }> = {
  online: { dot: 'online', label: 'En línea' },
  idle: { dot: 'away', label: 'Ausente' },
  dnd: { dot: 'dnd', label: 'No molestar' },
  offline: { dot: 'offline', label: 'Desconectado' },
};

interface MemberRowProps {
  member: ServerMember;
  profile?: PublicUser;
  status: UserPresenceStatus;
  /** Lo que está escuchando en Spotify (solo llega con estado visible). */
  activity?: UserActivity;
  isOwner: boolean;
  isPremium?: boolean;
  /** Aislamiento temporal vigente: muestra la marca con "Aislado hasta …". */
  isTimedOut?: boolean;
  /** Abrir el perfil con clic o Enter. */
  onOpen?: () => void;
  /** Hay menú de acciones (clic derecho o Shift+F10). */
  hasMenu: boolean;
  isMenuOpen: boolean;
  onOpenMenu: (x: number, y: number, origin: HTMLElement) => void;
}

export function MemberRow({
  member,
  profile,
  status,
  activity,
  isOwner,
  isPremium = false,
  isTimedOut = false,
  onOpen,
  hasMenu,
  isMenuOpen,
  onOpenMenu,
}: MemberRowProps) {
  const interactive = hasMenu || Boolean(onOpen);
  const customStatus = formatCustomStatus(profile);
  const presence = PRESENCE[status];

  return (
    <li
      aria-expanded={hasMenu ? isMenuOpen : undefined}
      aria-haspopup={hasMenu ? 'menu' : undefined}
      className={cx(
        'flex w-full animate-enter items-center gap-3 rounded-xl p-2 text-left transition-colors',
        interactive &&
          'cursor-pointer hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary-300',
        status === 'offline' && 'opacity-60',
      )}
      data-member-row=""
      onClick={onOpen}
      onContextMenu={(event: MouseEvent<HTMLLIElement>) => {
        if (!hasMenu) return;
        event.preventDefault();
        onOpenMenu(event.clientX, event.clientY, event.currentTarget);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLLIElement>) => {
        if (onOpen && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onOpen();
          return;
        }
        if (!hasMenu || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')))
          return;
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        onOpenMenu(bounds.left + 16, bounds.bottom, event.currentTarget);
      }}
      tabIndex={interactive ? 0 : undefined}
      title={member.userId}
    >
      <Avatar
        id={member.userId}
        name={profile?.name ?? member.userId}
        presence={presence.dot}
        presenceRing="border-surface"
        size="sm"
        src={profile?.avatar_url}
        tone="tone-brand"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">
            {profile?.name ?? member.userId.slice(0, 8)}
          </span>
          {isPremium && <PremiumBadge floating />}
          {isTimedOut && member.timedOutUntil && (
            <span
              className="shrink-0 text-warning-300"
              data-member-timeout=""
              title={memberTimeoutLabel(member.timedOutUntil)}
            >
              <Icon name="micOff" size={14} />
              <span className="sr-only">{memberTimeoutLabel(member.timedOutUntil)}</span>
            </span>
          )}
          {isOwner && (
            <span className="shrink-0 rounded-md bg-warning-500/10 px-1.5 py-0.5 text-[9px] font-bold text-warning-300 uppercase">
              Propietario
            </span>
          )}
        </span>
        <span className="sr-only">Identificador completo: {member.userId}</span>
        {customStatus && (
          <span
            className="block truncate text-[11px] text-fg-subtle"
            data-custom-status=""
            title={customStatus}
          >
            {customStatus}
          </span>
        )}
        {activity && <SpotifyActivityLine activity={activity} />}
        <span className="sr-only" data-presence={status}>
          {presence.label}
        </span>
      </span>
    </li>
  );
}
