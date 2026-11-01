import { useMemo } from 'react';

import { useUserProfiles } from '@discordia/core';
import type { ServerBan, ServerSummary } from '@discordia/core';

import { formatRelativeTime } from '../../components/relativeTime';
import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState } from '../../ui/EmptyState';
import { AdminSectionHeader, ListStatus, LoadMore } from './AdminSection';
import { isAlreadyUnbanned, loadBansErrorMessage, unbanErrorMessage } from './moderationErrors';
import { useModerationAction } from './useModerationAction';
import { usePagedList } from './usePagedList';

export function BansTab({ server }: { server: ServerSummary }) {
  const { moderation } = useServices();
  const toast = useToast();
  const bans = usePagedList<ServerBan>(
    server.id,
    (cursor, signal) => moderation.listBans(server.id, cursor, signal),
    (ban) => ban.id,
    loadBansErrorMessage,
  );

  const ids = useMemo(() => bans.items.flatMap((ban) => [ban.userId, ban.bannedBy]), [bans.items]);
  const profiles = useUserProfiles(ids);
  const nameOf = (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8);

  const unban = useModerationAction({
    run: async (ban: ServerBan) => {
      try {
        await moderation.unban(server.id, ban.userId);
        return 'unbanned' as const;
      } catch (error) {
        // Otro moderador ya lo desbaneó: la lista estaba desactualizada.
        if (isAlreadyUnbanned(error)) return 'already' as const;
        throw error;
      }
    },
    errorMessage: unbanErrorMessage,
    onSuccess: (ban, outcome) => {
      bans.remove(ban.id);
      toast.show(
        outcome === 'already'
          ? `${nameOf(ban.userId)} ya no estaba baneado.`
          : `${nameOf(ban.userId)} fue desbaneado. Puede volver con una invitación válida.`,
        { tone: 'success' },
      );
    },
  });

  const count = bans.items.length;

  return (
    <>
      <AdminSectionHeader
        description={
          bans.isLoading
            ? 'Quiénes no pueden volver a unirse.'
            : `${count} ${count === 1 ? 'usuario no puede' : 'usuarios no pueden'} volver a unirse.`
        }
        title="Usuarios baneados"
      />
      <ListStatus
        error={bans.error}
        isLoading={bans.isLoading}
        loadingLabel="Cargando baneados..."
        onRetry={() => void bans.reload()}
      />
      {!bans.isLoading && (
        <ul aria-label="Usuarios baneados">
          {bans.items.map((ban) => (
            <li
              className="mb-2 flex animate-enter items-center gap-3 rounded-2xl border border-white/5 p-4"
              key={ban.id}
            >
              <Avatar
                className="bg-surface-chip text-fg-subtle"
                name={nameOf(ban.userId)}
                src={profiles[ban.userId]?.avatar_url}
                tone="none"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{nameOf(ban.userId)}</span>
                <span className="block text-[10px] text-fg-faint">
                  Baneado por {nameOf(ban.bannedBy)} · {formatRelativeTime(ban.createdAt)}
                  {ban.reason && <> · {ban.reason}</>}
                </span>
              </span>
              <Button
                aria-label={`Desbanear a ${nameOf(ban.userId)}`}
                onClick={() => unban.request(ban)}
                size="sm"
                variant="success-soft"
              >
                Desbanear
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!bans.isLoading && !bans.error && count === 0 && (
        <EmptyState icon="shield" title="No hay usuarios baneados" />
      )}
      <LoadMore
        hasMore={bans.hasMore}
        isLoading={bans.isLoadingMore}
        onLoadMore={() => void bans.loadMore()}
      />

      {unban.target && (
        <ConfirmDialog
          confirmLabel="Desbanear"
          description="Va a poder volver a unirse con una invitación válida."
          error={unban.error}
          icon="shield"
          onClose={unban.cancel}
          onConfirm={() => void unban.confirm()}
          pending={unban.isPending}
          pendingLabel="Desbaneando..."
          title={`Desbanear a ${nameOf(unban.target.userId)}`}
          tone="success"
        />
      )}
    </>
  );
}
