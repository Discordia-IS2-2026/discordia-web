import { useId } from 'react';

import {
  formatCustomStatus,
  useCommonServers,
  usePublicProfile,
  useUserPresence,
} from '@discordia/core';
import type { UserPresenceStatus } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import type { Presence } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { PremiumBadge } from '../premium/PremiumBadge';
import { usePublicPremiumBadge } from '../premium/usePublicPremiumBadge';
import { SpotifyActivityCard } from '../activity/SpotifyActivity';
import { FriendActions } from '../friends/FriendActions';

const PRESENCE: Record<UserPresenceStatus, { dot: Presence; label: string }> = {
  online: { dot: 'online', label: 'En línea' },
  idle: { dot: 'away', label: 'Ausente' },
  dnd: { dot: 'dnd', label: 'No molestar' },
  offline: { dot: 'offline', label: 'Desconectado' },
};

interface MemberProfileModalProps {
  userId: string;
  onClose: () => void;
  /** Abre la conversación directa con este usuario; no carga mensajes en el perfil. */
  onSendDirectMessage?: (userId: string) => void;
}

/**
 * Perfil público de otro usuario (CA1): nombre, foto, descripción, estado de
 * actividad y servidores en común. No muestra email ni datos de mensajería
 * (CA2). Si la cuenta no está disponible, muestra el estado 404 (CA3).
 */
export function MemberProfileModal({
  userId,
  onClose,
  onSendDirectMessage,
}: MemberProfileModalProps) {
  const titleId = useId();
  const { profile, isLoading, notFound, error, reload } = usePublicProfile(userId);
  const servers = useCommonServers(userId, Boolean(profile));
  const { presence, activities } = useUserPresence([userId]);
  const activity = activities[userId];
  const status = PRESENCE[presence[userId] ?? 'offline'];
  const customStatus = formatCustomStatus(profile);
  const badge = usePublicPremiumBadge(
    !isLoading && !notFound && !error && profile?.id === userId ? userId : null,
  );

  return (
    <Modal
      className="max-w-[340px] p-5"
      label={profile ? `Perfil de ${profile.name}` : 'Perfil público'}
      onClose={onClose}
    >
      <IconButton
        className="absolute top-3 right-3"
        icon="x"
        label="Cerrar perfil"
        onClick={onClose}
        variant="soft"
      />
      {isLoading && (
        <p className="flex items-center gap-2 py-6 text-sm text-fg-subtle" role="status">
          <Spinner /> Cargando perfil...
        </p>
      )}
      {!isLoading && (notFound || error) && (
        <div className="grid gap-1 py-6 text-sm" role="alert">
          <strong>Perfil no disponible</strong>
          {notFound ? (
            <>
              <span className="text-fg-subtle">Este perfil no está disponible.</span>
              <span className="text-fg-subtle">
                La cuenta puede haber sido suspendida o eliminada.
              </span>
            </>
          ) : (
            <>
              <span className="text-fg-subtle">{error}</span>
              <Button
                className="mt-2 justify-self-start"
                onClick={reload}
                size="sm"
                variant="secondary"
              >
                Reintentar
              </Button>
            </>
          )}
        </div>
      )}
      {!isLoading && profile && (
        <>
          <Avatar
            className="animate-pop"
            id={userId}
            name={profile.name}
            presence={status.dot}
            presenceRing="border-surface-raised"
            size="lg"
            src={profile.avatar_url}
            tone="tone-brand"
          />
          <div className="mt-3 flex min-w-0 items-center gap-2">
            <h2 className="min-w-0 text-lg font-extrabold [overflow-wrap:anywhere]" id={titleId}>
              {profile.name}
            </h2>
            {badge.premium && <PremiumBadge />}
          </div>
          {badge.status === 'error' && (
            <button
              className="mt-1 text-xs text-fg-subtle underline"
              onClick={badge.reload}
              type="button"
            >
              No pudimos verificar la insignia Premium. Reintentar
            </button>
          )}
          {customStatus && (
            <p className="text-sm text-fg-secondary" data-custom-status="">
              {customStatus}
            </p>
          )}
          <p className="text-xs text-fg-subtle">{status.label}</p>

          {activity && <SpotifyActivityCard activity={activity} />}

          <section className="mt-4 rounded-xl bg-white/[0.03] p-3">
            <h3 className="text-[10px] font-bold text-fg-faint uppercase">Acerca de mí</h3>
            <p className="mt-2 text-sm text-fg-secondary">
              {profile.bio?.trim() ? profile.bio : 'Sin descripción.'}
            </p>
          </section>

          <section className="mt-3 rounded-xl bg-white/[0.03] p-3">
            <h3 className="text-[10px] font-bold text-fg-faint uppercase">Servidores en común</h3>
            {servers.isLoading && (
              <p className="mt-2 text-xs text-fg-subtle" role="status">
                Cargando servidores...
              </p>
            )}
            {!servers.isLoading && servers.error && (
              <p className="mt-2 text-xs text-danger-300" role="alert">
                {servers.error}{' '}
                <button className="underline" onClick={servers.reload} type="button">
                  Reintentar
                </button>
              </p>
            )}
            {!servers.isLoading && !servers.error && servers.servers.length === 0 && (
              <p className="mt-2 text-xs text-fg-subtle">No tienen servidores en común.</p>
            )}
            {servers.servers.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {servers.servers.map((server) => (
                  <li
                    className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-xs"
                    key={server.id}
                  >
                    <Avatar
                      className="h-5 w-5 rounded-md text-[9px]"
                      id={server.id}
                      initials={2}
                      name={server.name}
                      size="sm"
                      src={server.iconUrl}
                    />
                    {server.name}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {onSendDirectMessage && (
            <Button className="mt-3 w-full" onClick={() => onSendDirectMessage(userId)}>
              Mandar MD
            </Button>
          )}
          <FriendActions
            className="mt-2 flex gap-2"
            isBot={profile.is_bot}
            userId={userId}
            userName={profile.name}
          />
        </>
      )}
    </Modal>
  );
}
