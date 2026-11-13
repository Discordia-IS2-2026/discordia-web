import type { ServerMember, ServerSummary } from '@discordia/core';

export interface MemberActionHandlers {
  onOpenProfile?: (member: ServerMember) => void;
  onOpenDirectMessage?: (member: ServerMember) => void;
  onTransferOwnership?: (member: ServerMember) => void;
  onBanMember?: (member: ServerMember) => void;
  /** Cualquier miembro puede reportar a otro. */
  onReportMember?: (member: ServerMember) => void;
}

/** Qué puede hacer quien mira sobre ese miembro (el backend vuelve a validar todo). */
export function memberActions(
  member: ServerMember,
  server: ServerSummary,
  currentUserId: string | undefined,
  handlers: MemberActionHandlers,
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
  const canReport = isOther && Boolean(handlers.onReportMember);
  const hasMenu = canMessage || canTransfer || canBan || canReport || Boolean(currentUserId);
  return { canViewProfile, canMessage, canTransfer, canBan, canReport, hasMenu };
}
