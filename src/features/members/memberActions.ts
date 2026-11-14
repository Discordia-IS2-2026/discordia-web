import { isTimeoutActive } from '@discordia/core';
import type { ServerMember, ServerRole, ServerSummary } from '@discordia/core';

export interface MemberActionHandlers {
  onOpenProfile?: (member: ServerMember) => void;
  onOpenDirectMessage?: (member: ServerMember) => void;
  onTransferOwnership?: (member: ServerMember) => void;
  onBanMember?: (member: ServerMember) => void;
  onKickMember?: (member: ServerMember) => void;
  /** Solo llega si el actor modera (owner o ADMINISTRATOR), como kick y ban. */
  onTimeoutMember?: (member: ServerMember) => void;
  onLiftMemberTimeout?: (member: ServerMember) => void;
  /** Cualquier miembro puede reportar a otro. */
  onReportMember?: (member: ServerMember) => void;
}

/** Rol más alto de quien mira y del miembro (useTopRoles), para la jerarquía. */
export interface MemberRoleContext {
  actorRole?: ServerRole | null;
  targetRole?: ServerRole | null;
  /** Para tests; por defecto Date.now(). */
  now?: number;
}

/** Qué puede hacer quien mira sobre ese miembro (el backend vuelve a validar todo). */
export function memberActions(
  member: ServerMember,
  server: ServerSummary,
  currentUserId: string | undefined,
  handlers: MemberActionHandlers,
  { actorRole, targetRole, now = Date.now() }: MemberRoleContext = {},
) {
  const actorId = currentUserId?.toLowerCase();
  const memberId = member.userId.toLowerCase();
  const ownerId = server.ownerId.toLowerCase();
  const isOther = Boolean(actorId && actorId !== memberId);
  // Con isOther y actor === owner, el miembro nunca es el owner ni uno mismo.
  const isOwnerActing = isOther && actorId === ownerId;
  const canViewProfile = Boolean(handlers.onOpenProfile) && (!actorId || actorId !== memberId);
  const canMessage = isOther && Boolean(handlers.onOpenDirectMessage);
  const canTransfer = isOwnerActing && Boolean(handlers.onTransferOwnership);
  // onBanMember solo llega si el actor modera (owner o ADMINISTRATOR). Al owner
  // no lo banea nadie; la jerarquía entre roles la valida el backend.
  const canBan = isOther && memberId !== ownerId && Boolean(handlers.onBanMember);
  const canKick = isOther && memberId !== ownerId && Boolean(handlers.onKickMember);
  const canReport = isOther && Boolean(handlers.onReportMember);
  // Aislamiento: además de lo de kick, oculta lo que servers rechazaría seguro. Con
  // el rol más alto de cada uno (aproximación de useTopRoles): el owner modera a
  // cualquiera; un administrador, solo a roles estrictamente menores. Nunca a un
  // ADMINISTRATOR. Si igual responde un error, el modal lo muestra.
  const moderatesTarget =
    isOther &&
    memberId !== ownerId &&
    (isOwnerActing || (targetRole?.position ?? -1) < (actorRole?.position ?? -1));
  const targetIsAdministrator = Boolean(targetRole?.permissions.includes('ADMINISTRATOR'));
  const isTimedOut = isTimeoutActive(member.timedOutUntil, now);
  const canTimeout = moderatesTarget && !targetIsAdministrator && Boolean(handlers.onTimeoutMember);
  const canLiftTimeout = moderatesTarget && isTimedOut && Boolean(handlers.onLiftMemberTimeout);
  const hasMenu =
    canMessage ||
    canTransfer ||
    canBan ||
    canKick ||
    canTimeout ||
    canLiftTimeout ||
    canReport ||
    Boolean(currentUserId);
  return {
    canViewProfile,
    canMessage,
    canTransfer,
    canBan,
    canKick,
    canTimeout,
    canLiftTimeout,
    isTimedOut,
    canReport,
    hasMenu,
  };
}
