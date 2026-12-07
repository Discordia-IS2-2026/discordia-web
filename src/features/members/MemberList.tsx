import { useCallback, useEffect, useMemo, useState } from 'react';

import { useUserPresence, useUserProfiles } from '@discordia/core';
import type { ServerMember, ServerSummary } from '@discordia/core';

import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { IconButton } from '../../ui/IconButton';
import { Spinner } from '../../ui/Spinner';
import { usePublicPremiumBadges } from '../premium/usePublicPremiumBadge';
import { MemberContextMenu } from './MemberContextMenu';
import { memberActions } from './memberActions';
import type { MemberActionHandlers } from './memberActions';
import { MemberRow } from './MemberRow';
import { useMemberList } from './useMemberList';
import { useTopRoles } from './useTopRoles';

const NO_IDS: string[] = [];

/** Colores de los encabezados de grupo, del rol más alto al más bajo (como el prototipo). */
const GROUP_COLORS = [
  'text-danger-400',
  'text-primary-400',
  'text-success-400',
  'text-warning-400',
];

interface MemberListProps extends MemberActionHandlers {
  server: ServerSummary;
  /** Oculta: no muestra nada ni se suscribe a la presencia. */
  isOpen?: boolean;
  currentUserId?: string;
  onClose: () => void;
  refreshKey?: number;
}

interface MenuState {
  member: ServerMember;
  x: number;
  y: number;
  origin: HTMLElement;
}

/** Miembros del servidor agrupados por su rol principal, con presencia en vivo. */
export function MemberList({
  server,
  currentUserId,
  onClose,
  refreshKey = 0,
  isOpen = true,
  ...handlers
}: MemberListProps) {
  const list = useMemberList(server.id, refreshKey);
  const { roles, byUser } = useTopRoles(server.id, refreshKey);
  const memberIds = useMemo(() => list.members.map((member) => member.userId), [list.members]);
  const profiles = useUserProfiles(memberIds);
  const badges = usePublicPremiumBadges(isOpen ? memberIds : NO_IDS, server.id);
  const { presence, activities } = useUserPresence(isOpen ? memberIds : NO_IDS);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(() => {
    if (!isOpen) setMenu(null);
  }, [isOpen]);

  // Un grupo por rol (en orden de jerarquía) y "Miembros" para quien no tiene.
  const groups = useMemo(() => {
    const result = roles.map((role, index) => ({
      id: role.id,
      name: role.name,
      color: GROUP_COLORS[index % GROUP_COLORS.length],
      members: [] as ServerMember[],
    }));
    const rest = {
      id: 'members',
      name: 'Miembros',
      color: 'text-fg-subtle',
      members: [] as ServerMember[],
    };
    for (const member of list.members) {
      const group = result.find((item) => item.id === byUser[member.userId]?.id) ?? rest;
      group.members.push(member);
    }
    const online = (member: ServerMember) => (presence[member.userId] ?? 'offline') !== 'offline';
    return [...result, rest]
      .filter((group) => group.members.length > 0)
      .map((group) => ({
        ...group,
        members: [...group.members].sort((a, b) => Number(online(b)) - Number(online(a))),
      }));
  }, [roles, byUser, list.members, presence]);

  if (!isOpen) return null;

  const openMenu = (member: ServerMember, x: number, y: number, origin: HTMLElement) =>
    setMenu({
      member,
      origin,
      x: Math.max(8, Math.min(x, window.innerWidth - 204)),
      y: Math.max(8, Math.min(y, window.innerHeight - 320)),
    });

  return (
    <aside
      aria-label={`Miembros de ${server.name}`}
      className="flex w-full flex-col border-l border-white/5 bg-surface p-4"
      id="server-members-sidebar"
    >
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="font-bold">
            Miembros ·{' '}
            <span aria-label={`${list.members.length} miembros cargados`}>
              {list.members.length}
            </span>
          </h2>
          <p className="text-xs text-fg-subtle">
            {Object.values(presence).filter((status) => status !== 'offline').length} conectados
          </p>
        </div>
        <IconButton icon="x" label="Ocultar miembros" onClick={onClose} />
      </div>

      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        {list.isLoading && (
          <p className="flex items-center gap-2 text-sm text-fg-subtle" role="status">
            <Spinner /> Cargando miembros...
          </p>
        )}
        {!list.isLoading && list.error && list.members.length === 0 && (
          <div className="grid gap-2 rounded-xl bg-danger-500/5 p-3 text-xs" role="alert">
            <strong className="text-danger-300">Miembros no disponibles</strong>
            <span className="text-fg-subtle">{list.error}</span>
            <Button
              className="justify-self-start"
              onClick={list.reload}
              size="sm"
              variant="secondary"
            >
              Reintentar
            </Button>
          </div>
        )}
        {!list.isLoading && !list.error && list.members.length === 0 && (
          <p className="text-sm text-fg-subtle">Este servidor no tiene miembros para mostrar.</p>
        )}

        {groups.map((group) => (
          <section
            aria-label={`${group.name}: ${group.members.length}`}
            className="mb-6"
            key={group.id}
          >
            <h3 className={cx('mb-2 text-[10px] font-bold tracking-wider uppercase', group.color)}>
              {group.name} — {group.members.length}
            </h3>
            <ul className="space-y-1">
              {group.members.map((member) => {
                const actions = memberActions(member, server, currentUserId, handlers, {
                  actorRole: currentUserId ? byUser[currentUserId] : null,
                  targetRole: byUser[member.userId],
                });
                return (
                  <MemberRow
                    activity={activities[member.userId]}
                    hasMenu={actions.hasMenu}
                    isMenuOpen={menu?.member.membershipId === member.membershipId}
                    isOwner={member.userId.toLowerCase() === server.ownerId.toLowerCase()}
                    isPremium={badges.premiumUserIds.has(member.userId.toLowerCase())}
                    isTimedOut={actions.isTimedOut}
                    key={member.membershipId}
                    member={member}
                    onOpen={
                      actions.canViewProfile ? () => handlers.onOpenProfile?.(member) : undefined
                    }
                    onOpenMenu={(x, y, origin) => openMenu(member, x, y, origin)}
                    profile={profiles[member.userId]}
                    status={presence[member.userId] ?? 'offline'}
                  />
                );
              })}
            </ul>
          </section>
        ))}

        {list.error && list.members.length > 0 && (
          <p className="text-xs text-danger-300" role="alert">
            {list.error}
          </p>
        )}
        {badges.status === 'error' && (
          <p className="mt-2 text-xs text-fg-subtle" role="status">
            No pudimos verificar las insignias Premium.{' '}
            <button className="underline" onClick={badges.reload} type="button">
              Reintentar insignias
            </button>
          </p>
        )}
        {list.hasMore && (
          <Button
            className="w-full"
            loading={list.isLoadingMore}
            onClick={() => void list.loadMore()}
            size="sm"
            variant="secondary"
          >
            {list.isLoadingMore ? 'Cargando...' : 'Cargar más'}
          </Button>
        )}
      </div>

      {menu && list.members.some((member) => member.membershipId === menu.member.membershipId) && (
        <MemberContextMenu
          {...handlers}
          currentUserId={currentUserId}
          member={menu.member}
          memberName={profiles[menu.member.userId]?.name}
          onClose={closeMenu}
          origin={menu.origin}
          roles={{
            actorRole: currentUserId ? byUser[currentUserId] : null,
            targetRole: byUser[menu.member.userId],
          }}
          server={server}
          x={menu.x}
          y={menu.y}
        />
      )}
    </aside>
  );
}
