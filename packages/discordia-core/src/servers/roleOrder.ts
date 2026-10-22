import type { RoleManagementContext } from '../types/server';

/** Snapshot comparison for stale drafts, not an authorization token or server-side version. */
export const roleManagementRevision = (context: RoleManagementContext): string =>
  JSON.stringify(context);

/** Uses backend capabilities only: protected roles keep their absolute positions. */
export function isRoleOrderAllowed(
  context: RoleManagementContext,
  roleIds: readonly string[],
): boolean {
  if (roleIds.length !== context.roles.length || new Set(roleIds).size !== roleIds.length)
    return false;
  const positions = new Map(roleIds.map((id, index) => [id, roleIds.length - index - 1]));
  return context.roles.every((role) => {
    const position = positions.get(role.id);
    return (
      position !== undefined &&
      (position === role.position ||
        (role.capabilities.canReorder && context.actor.reorderablePositions.includes(position)))
    );
  });
}

/** Move through eligible slots only, skipping (never shifting) protected roles. */
export function moveRoleInAllowedSlots(
  context: RoleManagementContext,
  roleIds: readonly string[],
  fromId: string,
  toId: string,
): string[] | null {
  if (!isRoleOrderAllowed(context, roleIds)) return null;
  const eligible = new Set(
    context.roles.filter((role) => role.capabilities.canReorder).map((role) => role.id),
  );
  const slots = roleIds.flatMap((id, index) =>
    eligible.has(id) && context.actor.reorderablePositions.includes(roleIds.length - index - 1)
      ? [index]
      : [],
  );
  const values = slots.map((index) => roleIds[index]!);
  const from = values.indexOf(fromId),
    to = values.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return null;
  values.splice(to, 0, values.splice(from, 1)[0]!);
  const result = [...roleIds];
  slots.forEach((slot, index) => {
    result[slot] = values[index]!;
  });
  return isRoleOrderAllowed(context, result) ? result : null;
}
