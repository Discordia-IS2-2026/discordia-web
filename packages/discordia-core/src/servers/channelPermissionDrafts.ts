import { SERVER_PERMISSIONS } from '../types/server';
import type {
  BatchChannelPermissionsInput,
  ChannelPermissionChange,
  ChannelPermissionsSnapshot,
  ChannelRoleOverride,
} from '../types/server';

export type PermissionDecision = 'allow' | 'inherit' | 'deny';
export type ChannelPermissionDraft = { reset: true } | { allow: string[]; deny: string[] };
export type ChannelPermissionDrafts = Record<string, ChannelPermissionDraft>;
const same = (a: string[], b: string[]) =>
  JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

export const permissionDecision = (
  override: { allow: string[]; deny: string[] },
  permission: string,
): PermissionDecision =>
  override.allow.includes(permission)
    ? 'allow'
    : override.deny.includes(permission)
      ? 'deny'
      : 'inherit';

export const draftOverride = (role: ChannelRoleOverride, draft?: ChannelPermissionDraft) =>
  draft && 'reset' in draft
    ? { allow: [], deny: [] }
    : (draft ?? { allow: role.allow, deny: role.deny });

export const changePermissionDecision = (
  override: { allow: string[]; deny: string[] },
  permission: string,
  decision: PermissionDecision,
) => ({
  allow: [
    ...new Set([
      ...override.allow.filter((p) => p !== permission),
      ...(decision === 'allow' ? [permission] : []),
    ]),
  ].sort(),
  deny: [
    ...new Set([
      ...override.deny.filter((p) => p !== permission),
      ...(decision === 'deny' ? [permission] : []),
    ]),
  ].sort(),
});

export function channelPermissionChanges(
  snapshot: ChannelPermissionsSnapshot,
  drafts: ChannelPermissionDrafts,
): ChannelPermissionChange[] {
  return Object.entries(drafts).flatMap(([roleId, draft]): ChannelPermissionChange[] => {
    const role = snapshot.data.find((r) => r.roleId === roleId);
    // Never silently omit a draft whose resource disappeared; validation blocks sending it.
    if ('reset' in draft) return role?.configured ? [{ roleId, reset: true }] : [];
    if (role && same(draft.allow, role.allow) && same(draft.deny, role.deny)) return [];
    return [{ roleId, allow: [...draft.allow].sort(), deny: [...draft.deny].sort() }];
  });
}

export const hasUnknownChannelPermissions = (
  snapshot: ChannelPermissionsSnapshot,
  role: { allow: string[]; deny: string[] },
) =>
  [...role.allow, ...role.deny].some(
    (p) =>
      !snapshot.availablePermissions.includes(p) ||
      !SERVER_PERMISSIONS.some((known) => known === p),
  );

export function channelPermissionsValidation(
  snapshot: ChannelPermissionsSnapshot,
  drafts: ChannelPermissionDrafts,
  remote: ChannelPermissionsSnapshot | null,
): string | null {
  const changes = channelPermissionChanges(snapshot, drafts);
  if (
    Object.keys(drafts).some(
      (id) =>
        !snapshot.data.some((r) => r.roleId === id) ||
        (remote && !remote.data.some((r) => r.roleId === id)),
    )
  )
    return 'Un rol que estabas editando ya no está disponible. Descartá los cambios y actualizá para continuar.';
  if (
    changes.some((change) => {
      const original = snapshot.data.find((r) => r.roleId === change.roleId)!;
      return (
        hasUnknownChannelPermissions(snapshot, original) ||
        (!('reset' in change) && hasUnknownChannelPermissions(snapshot, change))
      );
    })
  )
    return 'Hay permisos desconocidos o incompatibles. No se eliminarán automáticamente; actualizá la aplicación antes de guardar.';
  if (changes.length > 50)
    return 'Podés guardar hasta 50 roles por operación. Cancelá cambios de algunos roles; no dividiremos el guardado automáticamente.';
  const body: BatchChannelPermissionsInput = { expectedVersion: snapshot.version, changes };
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength > 16 * 1024)
    return 'Los cambios superan los 16 KiB permitidos. Reducí el contenido antes de guardar; tu borrador se conserva.';
  return null;
}
