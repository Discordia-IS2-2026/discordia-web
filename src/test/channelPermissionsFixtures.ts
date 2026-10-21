import type { ChannelPermissionsSnapshot, ChannelType } from '@discordia/core';

export function channelPermissionsSnapshot(
  channelId = 'channel-a',
  type: ChannelType = 'TEXT',
  count = 2,
): ChannelPermissionsSnapshot {
  return {
    channelId,
    channelType: type,
    version: 5,
    availablePermissions:
      type === 'TEXT'
        ? ['VIEW_CHANNEL', 'SEND_MESSAGES', 'MENTION_ROLES', 'MENTION_EVERYONE']
        : ['VIEW_CHANNEL', 'CONNECT_VOICE'],
    data: Array.from({ length: count }, (_, index) => ({
      channelId,
      roleId: `role-${index}`,
      name: `Rol ${index}`,
      position: count - index - 1,
      configured: index === 0,
      allow: index === 0 ? ['VIEW_CHANNEL'] : [],
      deny: [],
    })),
  };
}
