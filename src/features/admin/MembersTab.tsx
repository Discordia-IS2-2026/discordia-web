import { useState } from 'react';

import type { ServerMember, ServerSummary } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { IconButton } from '../../ui/IconButton';
import { TextField } from '../../ui/TextField';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';
import { banErrorMessage, kickErrorMessage } from './moderationErrors';
import { useMemberDirectory } from './useMemberDirectory';
import { useModerationAction } from './useModerationAction';

const REASON_MAX_LENGTH = 512;
const dateFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium' });

interface MembersTabProps {
  server: ServerSummary;
  currentUserId: string | undefined;
  /** Un miembro dejó el servidor: la lista lateral también tiene que enterarse. */
  onMembersChanged: () => void;
}

export function MembersTab({ server, currentUserId, onMembersChanged }: MembersTabProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const directory = useMemberDirectory(server.id);
  const [query, setQuery] = useState('');
  const [reason, setReason] = useState('');
  const { nameOf } = directory;

  const kick = useModerationAction({
    run: (member: ServerMember) => moderation.kick(server.id, member.userId),
    errorMessage: kickErrorMessage,
    onSuccess: (member, result) => {
      if (result.persisted) {
        directory.remove(member.userId);
        onMembersChanged();
        toast.show(`${nameOf(member.userId)} fue expulsado.`, { tone: 'success' });
      } else {
        toast.show(
          `Expulsar todavía no está disponible en el servidor: ${nameOf(member.userId)} sigue siendo miembro.`,
          { duration: 6000 },
        );
      }
    },
  });

  const ban = useModerationAction({
    run: (member: ServerMember) =>
      moderation.ban(server.id, member.userId, reason.trim() || undefined),
    errorMessage: banErrorMessage,
    onSuccess: (member) => {
      directory.remove(member.userId);
      onMembersChanged();
      toast.show(`${nameOf(member.userId)} fue baneado.`, { tone: 'success' });
    },
  });

  const normalized = query.trim().toLowerCase();
  const visible = directory.items.filter(
    (member) => !normalized || nameOf(member.userId).toLowerCase().includes(normalized),
  );
  const canModerate = (member: ServerMember) =>
    member.userId !== currentUserId && member.userId !== server.ownerId;

  return (
    <>
      <AdminSectionHeader
        description={`Gestioná quién forma parte de ${server.name}.`}
        title="Miembros"
      />
      <TextField
        className="mb-5 max-w-md"
        compact
        hideLabel
        icon="search"
        label="Buscar miembros"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar miembros"
        type="search"
        value={query}
      />
      <ListStatus
        error={directory.error}
        isLoading={directory.isLoading}
        loadingLabel="Cargando miembros..."
        onRetry={() => void directory.reload()}
      />
      {!directory.isLoading && directory.items.length > 0 && (
        <>
          <p className="mb-3 text-xs font-bold text-fg-subtle uppercase">
            {directory.items.length} miembros
          </p>
          <div className="overflow-hidden rounded-2xl border border-white/5">
            <div
              aria-hidden="true"
              className="hidden grid-cols-[1fr_160px_120px] bg-white/[0.025] px-4 py-3 text-[10px] font-bold text-fg-faint uppercase md:grid"
            >
              <span>Usuario</span>
              <span>Rol</span>
              <span className="text-right">Acciones</span>
            </div>
            <ul aria-label="Miembros del servidor">
              {visible.map((member) => {
                const name = nameOf(member.userId);
                const isOwner = member.userId === server.ownerId;
                return (
                  <li
                    className="grid animate-enter grid-cols-[1fr_auto] items-center gap-3 border-t border-white/5 p-3 first:border-t-0 md:grid-cols-[1fr_160px_120px] md:px-4"
                    key={member.userId}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar
                        id={member.userId}
                        name={name}
                        src={directory.profiles[member.userId]?.avatar_url}
                        tone="tone-brand"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{name}</span>
                        <span className="block text-[11px] text-fg-faint">
                          Miembro desde {dateFormatter.format(new Date(member.joinedAt))}
                        </span>
                      </span>
                    </span>
                    <span className="hidden truncate text-sm text-fg-muted md:block">
                      {isOwner
                        ? 'Propietario'
                        : (directory.topRoles[member.userId]?.name ?? 'Miembro')}
                    </span>
                    <span className="flex justify-end gap-3">
                      {canModerate(member) && (
                        <>
                          <IconButton
                            className="text-fg-subtle hover:text-warning-400"
                            icon="userMinus"
                            label={`Expulsar a ${name}`}
                            onClick={() => kick.request(member)}
                          />
                          <IconButton
                            className="text-fg-subtle hover:text-danger-400"
                            icon="ban"
                            label={`Banear a ${name}`}
                            onClick={() => {
                              setReason('');
                              ban.request(member);
                            }}
                          />
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {visible.length === 0 && (
              <p className="p-6 text-center text-sm text-fg-subtle">
                Ningún miembro coincide con “{query.trim()}”.
              </p>
            )}
          </div>
          <LoadMore
            hasMore={directory.hasMore}
            isLoading={directory.isLoadingMore}
            onLoadMore={() => void directory.loadMore()}
          />
        </>
      )}

      {kick.target && (
        <ConfirmDialog
          confirmLabel="Expulsar"
          description={
            <>
              ¿Estás seguro? Esta acción afectará el acceso de este usuario al servidor. Va a poder
              volver con una invitación.
              {/* TODO(backend): quitar el aviso cuando exista el endpoint de expulsar. */}
              <span className="mt-2 block text-warning-300">
                Expulsar todavía no está disponible en el servidor: se va a simular.
              </span>
            </>
          }
          error={kick.error}
          icon="userMinus"
          onClose={kick.cancel}
          onConfirm={() => void kick.confirm()}
          pending={kick.isPending}
          pendingLabel="Expulsando..."
          title={`Expulsar a ${nameOf(kick.target.userId)}`}
          tone="warning"
        />
      )}

      {ban.target && (
        <ConfirmDialog
          confirmLabel="Banear"
          description="¿Estás seguro? No va a poder volver a unirse hasta que lo desbaneen."
          error={ban.error}
          icon="ban"
          onClose={ban.cancel}
          onConfirm={() => void ban.confirm()}
          pending={ban.isPending}
          pendingLabel="Baneando..."
          title={`Banear a ${nameOf(ban.target.userId)}`}
        >
          <TextField
            disabled={ban.isPending}
            label="Motivo (opcional)"
            maxLength={REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Queda en el registro de baneados"
            value={reason}
          />
        </ConfirmDialog>
      )}
    </>
  );
}
