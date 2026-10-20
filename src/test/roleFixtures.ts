import type { RoleManagementContext, ServerRole } from '@discordia/core';

export const serverRole = (
  id = 'members',
  serverId = 'server-a',
  permissions = ['MANAGE_ROLES', 'VIEW_CHANNEL'],
): ServerRole => ({
  id,
  serverId,
  name: id === 'members' ? 'Miembros' : id,
  position: 0,
  permissions,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
});
export function managementContext(serverId = 'server-a'): RoleManagementContext {
  const grantable = ['MANAGE_ROLES', 'SEND_MESSAGES', 'VIEW_CHANNEL'];
  return {
    serverId,
    actor: {
      isOwner: false,
      hasAdministratorRole: false,
      hasManageRolesPermission: true,
      highestRolePosition: 2,
      canCreateRoles: true,
      grantablePermissions: grantable,
      reorderablePositions: [],
    },
    roles: [
      {
        ...serverRole('Gestores', serverId, ['MANAGE_ROLES', 'SEND_MESSAGES']),
        position: 2,
        assignedToActor: true,
        capabilities: {
          canEditPermissions: false,
          selectablePermissions: [],
          requiredPermissions: ['MANAGE_ROLES'],
          canAssignToEligibleMembers: false,
          canRemoveFromEligibleMembers: false,
          canReorder: false,
        },
      },
      {
        ...serverRole('Privilegiado', serverId, ['CONNECT_VOICE']),
        position: 1,
        assignedToActor: false,
        capabilities: {
          canEditPermissions: false,
          selectablePermissions: [],
          requiredPermissions: [],
          canAssignToEligibleMembers: false,
          canRemoveFromEligibleMembers: false,
          canReorder: false,
        },
      },
      {
        ...serverRole('members', serverId),
        assignedToActor: true,
        capabilities: {
          canEditPermissions: true,
          selectablePermissions: grantable,
          requiredPermissions: ['MANAGE_ROLES'],
          canAssignToEligibleMembers: true,
          canRemoveFromEligibleMembers: true,
          canReorder: false,
        },
      },
    ],
  };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
