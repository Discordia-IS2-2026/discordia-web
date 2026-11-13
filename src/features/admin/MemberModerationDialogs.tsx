import { useMemo, useState } from 'react';

import { useUserProfiles } from '@discordia/core';
import type { ServerMember, ServerSummary } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { TextField } from '../../ui/TextField';
import { banErrorMessage, kickErrorMessage, transferErrorMessage } from './moderationErrors';
import { useModerationAction } from './useModerationAction';

const REASON_MAX_LENGTH = 512;

const useMemberName = (userId: string) => {
  const ids = useMemo(() => [userId], [userId]);
  return useUserProfiles(ids)[userId]?.name ?? userId.slice(0, 8);
};

interface MemberDialogProps {
  server: ServerSummary;
  member: ServerMember;
  onClose: () => void;
  onDone: () => void;
}

/** Kick closes this membership, without banning or preventing invitation rejoin. */
export function KickMemberDialog({ server, member, onClose, onDone }: MemberDialogProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const name = useMemberName(member.userId);
  const kick = useModerationAction({
    initialTarget: member,
    run: (target: ServerMember) => moderation.kick(server.id, target.membershipId),
    errorMessage: kickErrorMessage,
    onSuccess: () => {
      toast.show(`${name} fue expulsado.`, { tone: 'success' });
      onDone();
    },
  });
  return (
    <ConfirmDialog
      title={`Expulsar a ${name}`}
      description={`Perderá acceso a ${server.name} y sus canales. Podrá volver a unirse con una invitación nueva.`}
      confirmLabel="Expulsar del servidor"
      pendingLabel="Expulsando..."
      icon="userMinus"
      tone="warning"
      dismissible={false}
      pending={kick.isPending}
      error={kick.error}
      onClose={onClose}
      onConfirm={() => void kick.confirm()}
    />
  );
}

/** Banear desde el menú de un miembro: mismo flujo que la administración. */
export function BanMemberDialog({ server, member, onClose, onDone }: MemberDialogProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const name = useMemberName(member.userId);
  const [reason, setReason] = useState('');
  const ban = useModerationAction({
    initialTarget: member,
    run: (target: ServerMember) =>
      moderation.ban(server.id, target.userId, reason.trim() || undefined),
    errorMessage: banErrorMessage,
    onSuccess: () => {
      toast.show(`${name} fue baneado.`, { tone: 'success' });
      onDone();
    },
  });

  return (
    <ConfirmDialog
      confirmLabel="Banear"
      description="¿Estás seguro? No va a poder volver a unirse hasta que lo desbaneen."
      error={ban.error}
      icon="ban"
      onClose={onClose}
      onConfirm={() => void ban.confirm()}
      pending={ban.isPending}
      pendingLabel="Baneando..."
      title={`Banear a ${name}`}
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
  );
}

/** Pedir la transferencia de propiedad desde el menú de un miembro. */
export function TransferOwnershipDialog({ server, member, onClose, onDone }: MemberDialogProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const name = useMemberName(member.userId);
  const transfer = useModerationAction({
    initialTarget: member,
    run: (target: ServerMember) => moderation.requestOwnershipTransfer(server.id, target.userId),
    errorMessage: transferErrorMessage,
    onSuccess: () => {
      toast.show(`Le enviamos la solicitud a ${name}. La propiedad cambia cuando la acepte.`, {
        tone: 'success',
      });
      onDone();
    },
  });

  return (
    <ConfirmDialog
      confirmLabel="Enviar solicitud"
      description={`${name} va a recibir la solicitud. La propiedad cambia recién cuando la acepte, y hasta entonces podés cancelarla.`}
      error={transfer.error}
      icon="crown"
      onClose={onClose}
      onConfirm={() => void transfer.confirm()}
      pending={transfer.isPending}
      pendingLabel="Enviando..."
      title={`Transferir ownership a ${name}`}
      tone="warning"
    />
  );
}
