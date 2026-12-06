import { useCallback, useEffect, useState } from 'react';

import { getUserErrorMessage, useUserProfiles } from '@discordia/core';
import type { ServerMember, ServerSummary, UserOwnershipTransfer } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Icon } from '../../ui/Icon';
import { ListStatus, LoadMore } from './AdminSection';
import {
  cancelTransferErrorMessage,
  respondTransferErrorMessage,
  transferErrorMessage,
} from './moderationErrors';
import { useMemberDirectory } from './useMemberDirectory';
import { useModerationAction } from './useModerationAction';

interface OwnershipTabProps {
  server: ServerSummary;
  currentUserId: string | undefined;
  /** La propiedad cambió (aceptaste una transferencia): recargar los servidores. */
  onOwnershipChanged: () => void;
}

type IncomingDecision = { transfer: UserOwnershipTransfer; action: 'accept' | 'reject' };

export function OwnershipTab({ server, currentUserId, onOwnershipChanged }: OwnershipTabProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const isOwner = server.ownerId === currentUserId;
  const [transfers, setTransfers] = useState<UserOwnershipTransfer[]>([]);
  // Solo la primera carga muestra el estado de carga: las recargas tras una
  // acción mantienen la vista (sin parpadeo ni recargar los miembros).
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTransfers = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const all = await moderation.listMyOwnershipTransfers(signal);
        if (signal?.aborted) return;
        setTransfers(
          all.filter((item) => item.serverId === server.id && item.status === 'PENDING'),
        );
      } catch (caught) {
        if (!signal?.aborted)
          setError(getUserErrorMessage(caught, 'No se pudieron cargar las transferencias.'));
      } finally {
        if (!signal?.aborted) setHasLoaded(true);
      }
    },
    [moderation, server.id],
  );
  useEffect(() => {
    const controller = new AbortController();
    void loadTransfers(controller.signal);
    return () => controller.abort();
  }, [loadTransfers]);

  const outgoing = transfers.find((item) => item.fromOwnerId === currentUserId);
  const incoming = transfers.find((item) => item.toUserId === currentUserId);
  const profiles = useUserProfiles(transfers.flatMap((item) => [item.fromOwnerId, item.toUserId]));
  const nameOf = (userId: string) => profiles[userId]?.name ?? userId.slice(0, 8);

  const cancel = useModerationAction({
    run: (transfer: UserOwnershipTransfer) =>
      moderation.cancelOwnershipTransfer(transfer.serverId, transfer.id),
    errorMessage: cancelTransferErrorMessage,
    onSuccess: () => {
      toast.show('Se canceló la solicitud. La propiedad no cambió.', { tone: 'success' });
      void loadTransfers();
    },
  });

  const decide = useModerationAction({
    run: ({ transfer, action }: IncomingDecision) =>
      action === 'accept'
        ? moderation.acceptOwnershipTransfer(transfer.serverId, transfer.id)
        : moderation.rejectOwnershipTransfer(transfer.serverId, transfer.id),
    errorMessage: respondTransferErrorMessage,
    onSuccess: ({ action }) => {
      toast.show(
        action === 'accept'
          ? `Ahora sos propietario de ${server.name}.`
          : 'Rechazaste la transferencia.',
        { tone: 'success' },
      );
      void loadTransfers();
      if (action === 'accept') onOwnershipChanged();
    },
  });

  return (
    <div className="max-w-2xl">
      <div className="mb-5 grid h-14 w-14 animate-pop place-items-center rounded-[18px] bg-warning-500/10 text-warning-400">
        <Icon name="arrowRightLeft" />
      </div>
      <h2 className="text-2xl font-extrabold">Transferir ownership</h2>
      <p className="mt-2 text-sm leading-6 text-fg-subtle">
        La otra persona recibe una solicitud. Cuando la acepta, obtiene control completo del
        servidor; vos conservás tu rol actual, pero dejás de ser propietario.
      </p>

      <ListStatus
        error={error}
        isLoading={!hasLoaded}
        loadingLabel="Cargando transferencias..."
        onRetry={() => void loadTransfers()}
      />

      {hasLoaded && incoming && (
        <div className="mt-6 animate-enter rounded-2xl border border-primary-400/20 bg-primary-500/5 p-4">
          <p className="text-sm font-bold text-primary-200">
            {nameOf(incoming.fromOwnerId)} quiere transferirte {server.name}
          </p>
          <p className="mt-1 text-xs leading-5 text-fg-subtle">
            Si aceptás, pasás a ser propietario. {nameOf(incoming.fromOwnerId)} sigue siendo
            miembro.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              onClick={() => decide.request({ transfer: incoming, action: 'accept' })}
              size="sm"
            >
              Aceptar
            </Button>
            <Button
              onClick={() => decide.request({ transfer: incoming, action: 'reject' })}
              size="sm"
              variant="secondary"
            >
              Rechazar
            </Button>
          </div>
        </div>
      )}

      {isOwner ? (
        <>
          <div className="mt-6 rounded-2xl border border-warning-400/20 bg-warning-500/5 p-4">
            <p className="text-sm font-bold text-warning-300">Esta acción es sensible</p>
            <p className="mt-1 text-xs leading-5 text-fg-subtle">
              Solo el nuevo owner podrá devolverte la propiedad del servidor.
            </p>
          </div>
          {hasLoaded && outgoing && (
            <div className="mt-4 flex animate-enter flex-wrap items-center gap-3 rounded-2xl border border-white/5 p-4">
              <span className="min-w-0 flex-1 text-sm">
                Solicitud pendiente para <strong>{nameOf(outgoing.toUserId)}</strong>. Solo puede
                haber una a la vez.
              </span>
              <Button onClick={() => cancel.request(outgoing)} size="sm" variant="danger-soft">
                Cancelar solicitud
              </Button>
            </div>
          )}
          {hasLoaded && !error && (
            <NewOwnerPicker
              currentUserId={currentUserId}
              disabled={Boolean(outgoing)}
              onRequested={() => void loadTransfers()}
              server={server}
            />
          )}
        </>
      ) : (
        hasLoaded &&
        !incoming && (
          <p className="mt-6 rounded-2xl border border-white/5 p-4 text-sm text-fg-subtle">
            Solo el propietario puede transferir el servidor.
          </p>
        )
      )}

      {cancel.target && (
        <ConfirmDialog
          confirmLabel="Cancelar solicitud"
          description={`La solicitud para ${nameOf(cancel.target.toUserId)} se cancela sin cambiar el propietario.`}
          error={cancel.error}
          icon="arrowRightLeft"
          onClose={cancel.cancel}
          onConfirm={() => void cancel.confirm()}
          pending={cancel.isPending}
          pendingLabel="Cancelando..."
          title="Cancelar transferencia"
          cancelLabel="Volver"
        />
      )}

      {decide.target && (
        <ConfirmDialog
          confirmLabel={decide.target.action === 'accept' ? 'Aceptar transferencia' : 'Rechazar'}
          description={
            decide.target.action === 'accept'
              ? `Vas a ser propietario de ${server.name}.`
              : 'La solicitud se cierra y la propiedad no cambia.'
          }
          error={decide.error}
          icon="arrowRightLeft"
          onClose={decide.cancel}
          onConfirm={() => void decide.confirm()}
          pending={decide.isPending}
          pendingLabel="Procesando..."
          title={
            decide.target.action === 'accept' ? 'Aceptar transferencia' : 'Rechazar transferencia'
          }
          tone={decide.target.action === 'accept' ? 'primary' : 'danger'}
          cancelLabel="Volver"
        />
      )}
    </div>
  );
}

interface NewOwnerPickerProps {
  server: ServerSummary;
  currentUserId: string | undefined;
  disabled: boolean;
  onRequested: () => void;
}

function NewOwnerPicker({ server, currentUserId, disabled, onRequested }: NewOwnerPickerProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const directory = useMemberDirectory(server.id);
  const { nameOf } = directory;
  const candidates = directory.items.filter((member) => member.userId !== currentUserId);

  const transfer = useModerationAction({
    run: (member: ServerMember) => moderation.requestOwnershipTransfer(server.id, member.userId),
    errorMessage: transferErrorMessage,
    onSuccess: (member) => {
      toast.show(
        `Le enviamos la solicitud a ${nameOf(member.userId)}. La propiedad cambia cuando la acepte.`,
        { tone: 'success' },
      );
      onRequested();
    },
  });

  return (
    <>
      <p className="mt-6 mb-2 text-xs font-bold text-fg-subtle uppercase">
        Seleccionar nuevo owner
      </p>
      <ListStatus
        error={directory.error}
        isLoading={directory.isLoading}
        loadingLabel="Cargando miembros..."
        onRetry={() => void directory.reload()}
      />
      <ul aria-label="Candidatos a propietario">
        {candidates.map((member) => (
          <li key={member.userId}>
            <button
              className="mb-2 flex w-full animate-enter items-center gap-3 rounded-2xl border border-white/5 p-3 text-left transition-colors hover:bg-white/[0.025] focus-visible:outline-2 focus-visible:outline-primary-300 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={disabled}
              onClick={() => transfer.request(member)}
              type="button"
            >
              <Avatar
                id={member.userId}
                name={nameOf(member.userId)}
                src={directory.profiles[member.userId]?.avatar_url}
                tone="tone-brand"
              />
              <span className="flex-1 text-sm font-semibold">{nameOf(member.userId)}</span>
              <Icon name="arrowRightLeft" />
            </button>
          </li>
        ))}
      </ul>
      {!directory.isLoading && candidates.length === 0 && (
        <p className="text-sm text-fg-subtle">No hay otros miembros a quienes transferir.</p>
      )}
      <LoadMore
        hasMore={directory.hasMore}
        isLoading={directory.isLoadingMore}
        onLoadMore={() => void directory.loadMore()}
      />

      {transfer.target && (
        <ConfirmDialog
          confirmLabel="Enviar solicitud"
          description={`${nameOf(transfer.target.userId)} va a recibir la solicitud. La propiedad cambia recién cuando la acepte, y hasta entonces podés cancelarla.`}
          error={transfer.error}
          icon="arrowRightLeft"
          onClose={transfer.cancel}
          onConfirm={() => void transfer.confirm()}
          pending={transfer.isPending}
          pendingLabel="Enviando..."
          title={`Transferir ownership a ${nameOf(transfer.target.userId)}`}
          tone="warning"
        />
      )}
    </>
  );
}
