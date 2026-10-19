export interface ServerSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
}

export interface Server extends ServerSummary {
  createdAt: string;
  updatedAt: string;
}

export interface ServerListResponse {
  data: ServerSummary[];
}

export interface LeaveServerResponse {
  serverId: string;
  leftNow: boolean;
}

export interface ServerMember {
  membershipId: string;
  userId: string;
  joinedAt: string;
}

export interface ServerMembersPage {
  data: ServerMember[];
  nextCursor: string | null;
}

/**
 * Rol de un servidor (`GET /servers/{serverId}/roles`). `permissions` es el
 * catálogo de servidores (ADMINISTRATOR, VIEW_CHANNEL, SEND_MESSAGES,
 * CONNECT_VOICE, MENTION_ROLES).
 */
export interface ServerRole {
  id: string;
  serverId: string;
  name: string;
  position: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ServerRolesResponse {
  data: ServerRole[];
}

export interface CreateServerInput {
  name: string;
}

export type ChannelType = 'TEXT' | 'VOICE';

export interface CreateChannelInput {
  name: string;
  type: ChannelType;
  categoryId: string | null;
}

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
  topic: string | null;
  categoryId: string | null;
  position: number;
  createdAt: string;
}

export interface UpdateChannelInput {
  name?: string;
  topic?: string | null;
  categoryId?: string | null;
  position?: number;
}

export interface Category {
  id: string;
  serverId: string;
  name: string;
  position: number;
  createdAt: string;
}

export interface CreateCategoryInput {
  name: string;
}

export interface ServerBansPage {
  data: ServerBan[];
  nextCursor: string | null;
}

export interface ServerBan {
  id: string;
  serverId: string;
  userId: string;
  bannedBy: string;
  reason: string | null;
  createdAt: string;
}
