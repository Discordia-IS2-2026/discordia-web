/** suspended: el staff bloqueó el servidor; sus endpoints responden 403 hasta que lo reactive. */
export type ServerStatus = 'active' | 'suspended';

export interface ServerSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
  /** GET /servers/me siempre lo manda; ausente (p. ej. al crear) equivale a active. */
  status?: ServerStatus;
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
