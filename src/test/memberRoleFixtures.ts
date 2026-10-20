import type { MemberRolesContext } from '@discordia/core';

export const memberRoleContext = (
  serverId = 'server',
  membershipId = 'membership',
): MemberRolesContext => ({
  serverId,
  membershipId,
  roles: [
    {
      roleId: 'protected',
      name: 'Administrador',
      position: 2,
      assigned: false,
      canAssign: false,
      canRemove: false,
      assignUnavailableReason: 'INSUFFICIENT_ROLE_HIERARCHY',
      removeUnavailableReason: 'INSUFFICIENT_ROLE_HIERARCHY',
    },
    {
      roleId: 'assigned',
      name: 'Miembro',
      position: 1,
      assigned: true,
      canAssign: false,
      canRemove: true,
      assignUnavailableReason: 'ROLE_ALREADY_ASSIGNED',
      removeUnavailableReason: null,
    },
    {
      roleId: 'available',
      name: 'Lector',
      position: 0,
      assigned: false,
      canAssign: true,
      canRemove: false,
      assignUnavailableReason: null,
      removeUnavailableReason: 'ROLE_NOT_ASSIGNED',
    },
  ],
});
