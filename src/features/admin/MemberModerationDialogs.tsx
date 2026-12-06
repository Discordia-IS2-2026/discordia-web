import { useMemo, useState } from 'react';

import {
  MEMBER_TIMEOUT_DURATIONS,
  MEMBER_TIMEOUT_REASON_MAX_LENGTH,
  getLiftMemberTimeoutErrorMessage,
  getMemberTimeoutErrorMessage,
  memberTimeoutDialogCopy,
  timeoutUntilPhrase,
  useUserProfiles,
} from '@discordia/core';
import type { MemberTimeoutDurationSeconds, ServerMember, ServerSummary } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { TextField } from '../../ui/TextField';
import { cx } from '../../ui/cx';
import { banErrorMessage, kickErrorMessage, transferErrorMessage } from './moderationErrors';
import { useModerationAction } from './useModerationAction';

const REASON_MAX_LENGTH = 512;

const useMemberName = (userId: string) => {
  const ids = useMemo(() => [userId], [userId]);
  return useUserProfiles(ids)[userId]?.name?.trim() || 'Usuario desconocido';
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
      icon="arrowRightLeft"
      onClose={onClose}
      onConfirm={() => void transfer.confirm()}
      pending={transfer.isPending}
      pendingLabel="Enviando..."
      title={`Transferir ownership a ${name}`}
      tone="warning"
    />
  );
}

/**
 * Aislar temporalmente (CA1): elegir la duración, motivo opcional y confirmar. Mismo
 * flujo que banear; servers valida autoridad, jerarquía y duración.
 */
export function TimeoutMemberDialog({ server, member, onClose, onDone }: MemberDialogProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const name = useMemberName(member.userId);
  const [duration, setDuration] = useState<MemberTimeoutDurationSeconds>(
    MEMBER_TIMEOUT_DURATIONS[0].seconds,
  );
  const [reason, setReason] = useState('');
  // Ya aislado: aislarlo de nuevo reemplaza el aislamiento (servers hace upsert).
  const copy = memberTimeoutDialogCopy(name, member.timedOutUntil);
  const timeout = useModerationAction({
    initialTarget: member,
    run: (target: ServerMember) =>
      moderation.timeoutMember(server.id, target.membershipId, {
        durationSeconds: duration,
        reason: reason.trim() || null,
      }),
    errorMessage: getMemberTimeoutErrorMessage,
    onSuccess: (_target, result) => {
      toast.show(`${name} quedó aislado ${timeoutUntilPhrase(result.until)}.`, {
        tone: 'success',
      });
      onDone();
    },
  });

  return (
    <ConfirmDialog
      confirmLabel={copy.confirmLabel}
      description="No va a poder enviar mensajes, reaccionar ni hablar por voz hasta que termine. Sigue en el servidor y puede leer y escuchar."
      error={timeout.error}
      icon="micOff"
      onClose={onClose}
      onConfirm={() => void timeout.confirm()}
      pending={timeout.isPending}
      pendingLabel={copy.pendingLabel}
      title={copy.title}
      tone="warning"
    >
      {copy.currentNotice && (
        <p className="mb-3 rounded-xl bg-warning-500/10 p-3 text-xs text-warning-200" role="note">
          {copy.currentNotice}
        </p>
      )}
      <fieldset className="mb-3 grid gap-2" disabled={timeout.isPending}>
        <legend className="mb-1.5 text-xs font-semibold text-fg-subtle">Duración</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {MEMBER_TIMEOUT_DURATIONS.map((option) => (
            <label
              className={cx(
                'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors',
                duration === option.seconds
                  ? 'border-warning-400/60 bg-warning-500/10 text-fg'
                  : 'border-white/10 text-fg-subtle hover:bg-white/5',
              )}
              key={option.seconds}
            >
              <input
                checked={duration === option.seconds}
                className="accent-warning-400"
                name="timeout-duration"
                onChange={() => setDuration(option.seconds)}
                type="radio"
                value={option.seconds}
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        disabled={timeout.isPending}
        label="Motivo (opcional)"
        maxLength={MEMBER_TIMEOUT_REASON_MAX_LENGTH}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Solo lo ven los moderadores"
        value={reason}
      />
    </ConfirmDialog>
  );
}

/** Quitar el aislamiento antes de que venza (CA3). */
export function LiftMemberTimeoutDialog({ server, member, onClose, onDone }: MemberDialogProps) {
  const { moderation } = useServices();
  const toast = useToast();
  const name = useMemberName(member.userId);
  const lift = useModerationAction({
    initialTarget: member,
    run: (target: ServerMember) => moderation.liftMemberTimeout(server.id, target.membershipId),
    errorMessage: getLiftMemberTimeoutErrorMessage,
    onSuccess: () => {
      toast.show(`${name} ya puede volver a escribir y hablar.`, { tone: 'success' });
      onDone();
    },
  });
  return (
    <ConfirmDialog
      confirmLabel="Quitar aislamiento"
      description={`${name} recupera en el acto la posibilidad de enviar mensajes y hablar por voz.`}
      error={lift.error}
      icon="mic"
      onClose={onClose}
      onConfirm={() => void lift.confirm()}
      pending={lift.isPending}
      pendingLabel="Quitando..."
      title={`Quitar el aislamiento de ${name}`}
      tone="primary"
    />
  );
}
