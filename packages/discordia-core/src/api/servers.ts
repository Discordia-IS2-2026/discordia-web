import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { AuditLogPage, AuditLogFilters, AuditLogParticipants } from '../types/auditLog';
import { withChannelAccessRefresh } from '../servers/channelAccessChanges';
import type { ServerActivityMetrics, ServerActivityPeriod } from '../types/serverActivity';
import type { MemberGrowth } from '../types/memberGrowth';
import type { MemberTimeout, MyMemberTimeout, SetMemberTimeoutInput } from '../types/memberTimeout';
import type {
  Category,
  CreateCategoryInput,
  Channel,
  VisibleChannel,
  CreateChannelInput,
  CreateServerInput,
  CreateThreadInput,
  UpdateServerInput,
  DefaultPermissions,
  WordFilter,
  ResolvedEmoji,
  ServerEmoji,
  ServerEmojiList,
  LeaveServerResponse,
  Server,
  ServerListResponse,
  ServerMembersPage,
  ServerRolesResponse,
  ServerSummary,
  ThreadChannel,
  UpdateChannelInput,
  UpdateThreadInput,
  ServerBansPage,
  ServerBan,
  RoleManagementContext,
  ServerRole,
  MemberRolesContext,
  ChannelPermissionsSnapshot,
  BatchChannelPermissionsInput,
  DefaultRoleResponse,
  RoleMembersPage,
  CommonServersResponse,
  ServerTemplate,
} from '../types/server';
import type {
  CreateReportInput,
  ReportClosingStatus,
  ReportStatus,
  ServerReport,
  ServerReportsPage,
} from '../types/report';

export const serversApi = {
  /** Kick targets a membership, not a user ID: stale retries cannot remove a rejoin. */
  kickMember: (serverId: string, membershipId: string) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.delete<void>(
        `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}`,
        { headers: getAuthHeaders() },
      ),
    ),
  /** Aísla temporalmente a un miembro (o reemplaza su aislamiento). */
  timeoutMember: (serverId: string, membershipId: string, input: SetMemberTimeoutInput) =>
    apiClient.put<MemberTimeout>(
      `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}/timeout`,
      input,
      { headers: getAuthHeaders() },
    ),
  /** Levanta el aislamiento. Idempotente: 204 aunque ya no estuviera aislado. */
  liftMemberTimeout: (serverId: string, membershipId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}/timeout`,
      { headers: getAuthHeaders() },
    ),
  /** El aislamiento propio vigente en ese servidor (sin paginar miembros). */
  getMyMemberTimeout: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<MyMemberTimeout>(`/servers/${encodeURIComponent(serverId)}/members/me/timeout`, {
      headers: getAuthHeaders(),
      signal,
      cache: 'no-store',
    }),
  getActivityMetrics: async (
    serverId: string,
    period: ServerActivityPeriod,
    signal?: AbortSignal,
  ) =>
    apiClient.get<ServerActivityMetrics>(
      `/servers/${encodeURIComponent(serverId)}/activity-metrics?period=${period}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  getMemberGrowth: async (serverId: string, period: ServerActivityPeriod, signal?: AbortSignal) =>
    apiClient.get<MemberGrowth>(
      `/servers/${encodeURIComponent(serverId)}/member-growth?period=${period}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  setDefaultRole: (serverId: string, roleId: string | null, signal?: AbortSignal) =>
    apiClient.put<DefaultRoleResponse>(
      `/servers/${encodeURIComponent(serverId)}/default-role`,
      { roleId },
      { headers: getAuthHeaders(), signal },
    ),
  deleteRole: (serverId: string, roleId: string, signal?: AbortSignal) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.delete<void>(
        `/servers/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(roleId)}`,
        { headers: getAuthHeaders(), signal },
      ),
    ),
  listRoleMembers: (
    serverId: string,
    roleId: string,
    cursor?: string,
    signal?: AbortSignal,
    limit = 50,
  ) => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set('cursor', cursor);
    return apiClient.get<RoleMembersPage>(
      `/servers/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(roleId)}/members?${query}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    );
  },
  getChannelPermissions: (serverId: string, channelId: string, signal?: AbortSignal) =>
    apiClient.get<ChannelPermissionsSnapshot>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/permissions`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  batchChannelPermissions: (
    serverId: string,
    channelId: string,
    input: BatchChannelPermissionsInput,
    signal?: AbortSignal,
  ) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.put<ChannelPermissionsSnapshot>(
        `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/permissions/batch`,
        input,
        { headers: getAuthHeaders(), signal },
      ),
    ),
  reorderRoles: (serverId: string, roleIds: string[], signal?: AbortSignal) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.put<ServerRolesResponse>(
        `/servers/${encodeURIComponent(serverId)}/roles/order`,
        { roleIds },
        { headers: getAuthHeaders(), signal },
      ),
    ),
  getMemberRoles: (serverId: string, membershipId: string, signal?: AbortSignal) =>
    apiClient.get<MemberRolesContext>(
      `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}/roles`,
      { headers: getAuthHeaders(), signal },
    ),
  assignMemberRole: (
    serverId: string,
    membershipId: string,
    roleId: string,
    signal?: AbortSignal,
  ) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.put<void>(
        `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}/roles/${encodeURIComponent(roleId)}`,
        undefined,
        { headers: getAuthHeaders(), signal },
      ),
    ),
  removeMemberRole: (
    serverId: string,
    membershipId: string,
    roleId: string,
    signal?: AbortSignal,
  ) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.delete<void>(
        `/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(membershipId)}/roles/${encodeURIComponent(roleId)}`,
        { headers: getAuthHeaders(), signal },
      ),
    ),
  getRoleManagementContext: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<RoleManagementContext>(
      `/servers/${encodeURIComponent(serverId)}/roles/management-context`,
      { headers: getAuthHeaders(), signal },
    ),
  createRole: (serverId: string, name: string) =>
    apiClient.post<ServerRole>(
      `/servers/${encodeURIComponent(serverId)}/roles`,
      { name },
      { headers: getAuthHeaders() },
    ),
  updateRolePermissions: (serverId: string, roleId: string, permissions: string[]) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.put<ServerRole>(
        `/servers/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(roleId)}/permissions`,
        { permissions },
        { headers: getAuthHeaders() },
      ),
    ),
  reorderCategory: (serverId: string, categoryId: string, position: number) =>
    apiClient.patch<Category>(
      `/servers/${encodeURIComponent(serverId)}/categories/${encodeURIComponent(categoryId)}`,
      { position },
      { headers: getAuthHeaders() },
    ),
  /** Servidores activos en comun con otro usuario (CA1). */
  listCommonServers: (userId: string, signal?: AbortSignal) =>
    apiClient.get<CommonServersResponse>(`/servers/common/${encodeURIComponent(userId)}`, {
      headers: getAuthHeaders(),
      signal,
      cache: 'no-store',
    }),
  listMembers: (serverId: string, cursor?: string, signal?: AbortSignal) => {
    const searchParams = new URLSearchParams({ limit: '50' });
    if (cursor) searchParams.set('cursor', cursor);

    return apiClient.get<ServerMembersPage>(
      `/servers/${encodeURIComponent(serverId)}/members?${searchParams.toString()}`,
      {
        headers: getAuthHeaders(),
        signal,
      },
    );
  },
  leave: (serverId: string) =>
    apiClient.delete<LeaveServerResponse>(`/servers/${encodeURIComponent(serverId)}/members/me`, {
      headers: getAuthHeaders(),
    }),
  listRoles: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<ServerRolesResponse>(`/servers/${encodeURIComponent(serverId)}/roles`, {
      headers: getAuthHeaders(),
      signal,
    }),
  /** Permisos base de los miembros (`Server.defaultPermissions`). Cualquier miembro. */
  getDefaultPermissions: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<DefaultPermissions>(`/servers/${encodeURIComponent(serverId)}/permissions`, {
      headers: getAuthHeaders(),
      signal,
    }),
  /** Reemplaza los permisos base. Owner o ADMINISTRATOR. */
  updateDefaultPermissions: (serverId: string, permissions: string[]) =>
    withChannelAccessRefresh(
      serverId,
      apiClient.put<DefaultPermissions>(
        `/servers/${encodeURIComponent(serverId)}/permissions`,
        { permissions },
        { headers: getAuthHeaders() },
      ),
    ),
  /** Palabras prohibidas del servidor. Owner o ADMINISTRATOR; el resto recibe 403. */
  getWordFilter: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<WordFilter>(`/servers/${encodeURIComponent(serverId)}/word-filter`, {
      headers: getAuthHeaders(),
      signal,
    }),
  /** Reemplaza la lista completa; aplica a los mensajes enviados desde ese momento. */
  updateWordFilter: (serverId: string, words: string[]) =>
    apiClient.put<WordFilter>(
      `/servers/${encodeURIComponent(serverId)}/word-filter`,
      { words },
      { headers: getAuthHeaders() },
    ),
  /** Emojis personalizados activos del servidor (cualquier miembro). */
  listEmojis: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<ServerEmojiList>(`/servers/${encodeURIComponent(serverId)}/emojis`, {
      headers: getAuthHeaders(),
      signal,
    }),
  /** Registra un emoji ya subido a media (purpose `emoji`). Ver `uploadServerEmoji`. */
  createEmoji: (serverId: string, name: string, objectKey: string) =>
    apiClient.post<ServerEmoji>(
      `/servers/${encodeURIComponent(serverId)}/emojis`,
      { name, objectKey },
      { headers: getAuthHeaders() },
    ),
  /** Baja lógica: lo ya enviado se sigue viendo. */
  deleteEmoji: (serverId: string, emojiId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/emojis/${encodeURIComponent(emojiId)}`,
      { headers: getAuthHeaders() },
    ),
  /** Nombre e imagen de hasta 100 emojis (de cualquier servidor, incluidos eliminados). */
  resolveEmojis: (ids: readonly string[], signal?: AbortSignal) =>
    apiClient.get<{ emojis: ResolvedEmoji[] }>(
      `/servers/emojis?ids=${ids.map(encodeURIComponent).join(',')}`,
      { headers: getAuthHeaders(), signal },
    ),
  delete: (serverId: string, confirmationName: string) =>
    apiClient.delete<void>(`/servers/${encodeURIComponent(serverId)}`, {
      headers: getAuthHeaders(),
      body: { confirmationName },
    }),
  listCategories: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<Category[]>(`/servers/${encodeURIComponent(serverId)}/categories`, {
      headers: getAuthHeaders(),
      signal,
    }),
  createCategory: (serverId: string, input: CreateCategoryInput) =>
    apiClient.post<Category>(`/servers/${encodeURIComponent(serverId)}/categories`, input, {
      headers: getAuthHeaders(),
    }),
  list: async (signal?: AbortSignal): Promise<ServerSummary[]> => {
    const response = await apiClient.get<ServerListResponse>('/servers/me', {
      headers: getAuthHeaders(),
      signal,
    });

    return response.data;
  },
  /** Catálogo fijo de plantillas para "Crear servidor" (`GET /servers/templates`). */
  listTemplates: async (signal?: AbortSignal): Promise<ServerTemplate[]> => {
    const response = await apiClient.get<{ data: ServerTemplate[] }>('/servers/templates', {
      headers: getAuthHeaders(),
      signal,
    });
    return response.data;
  },
  create: (input: CreateServerInput) =>
    apiClient.post<Server>('/servers', input, {
      headers: getAuthHeaders(),
    }),
  /** Edita nombre, ícono o banner (owner o ADMINISTRATOR). Devuelve el servidor vigente. */
  update: (serverId: string, input: UpdateServerInput, signal?: AbortSignal) =>
    apiClient.patch<Server>(`/servers/${encodeURIComponent(serverId)}`, input, {
      headers: getAuthHeaders(),
      signal,
    }),
  listChannels: async (serverId: string, signal?: AbortSignal): Promise<VisibleChannel[]> => {
    const channels = await apiClient.get<Channel[]>(
      `/servers/${encodeURIComponent(serverId)}/channels`,
      {
        headers: getAuthHeaders(),
        signal,
        cache: 'no-store',
      },
    );
    if (
      !Array.isArray(channels) ||
      channels.some(
        (channel) =>
          !channel ||
          channel.serverId !== serverId ||
          typeof channel.id !== 'string' ||
          (channel.type !== 'TEXT' && channel.type !== 'VOICE' && channel.type !== 'THREAD'),
      )
    ) {
      throw new Error('La respuesta de canales no es válida.');
    }
    return channels.map((channel) => ({
      ...channel,
      effectivePermissions:
        Array.isArray(channel.effectivePermissions) &&
        channel.effectivePermissions.every((permission) => typeof permission === 'string')
          ? [...new Set(channel.effectivePermissions)]
          : [],
    }));
  },
  createChannel: (serverId: string, input: CreateChannelInput) =>
    apiClient.post<Channel>(`/servers/${encodeURIComponent(serverId)}/channels`, input, {
      headers: getAuthHeaders(),
    }),
  updateChannel: (serverId: string, channelId: string, input: UpdateChannelInput) =>
    apiClient.patch<Channel>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`,
      input,
      { headers: getAuthHeaders() },
    ),
  deleteChannel: (serverId: string, channelId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`,
      { headers: getAuthHeaders(), body: { confirm: true } },
    ),
  listThreads: (
    serverId: string,
    parentChannelId: string,
    includeArchived = false,
    signal?: AbortSignal,
  ) =>
    apiClient.get<ThreadChannel[]>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(parentChannelId)}/threads?includeArchived=${includeArchived}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  createThread: (serverId: string, parentChannelId: string, input: CreateThreadInput) =>
    apiClient.post<ThreadChannel>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(parentChannelId)}/threads`,
      input,
      { headers: getAuthHeaders() },
    ),
  getThread: (serverId: string, threadId: string, signal?: AbortSignal) =>
    apiClient.get<ThreadChannel>(
      `/servers/${encodeURIComponent(serverId)}/threads/${encodeURIComponent(threadId)}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  updateThread: (serverId: string, threadId: string, input: UpdateThreadInput) =>
    apiClient.patch<ThreadChannel>(
      `/servers/${encodeURIComponent(serverId)}/threads/${encodeURIComponent(threadId)}`,
      input,
      { headers: getAuthHeaders() },
    ),
  deleteThread: (serverId: string, threadId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/threads/${encodeURIComponent(threadId)}`,
      { headers: getAuthHeaders() },
    ),

  banMember: (serverId: string, userId: string, reason?: string) =>
    apiClient.post<ServerBan>(
      `/servers/${encodeURIComponent(serverId)}/bans`,
      { userId, ...(reason ? { reason } : {}) },
      { headers: getAuthHeaders() },
    ),
  listAuditLog: (
    serverId: string,
    cursor?: string,
    signal?: AbortSignal,
    filters: AuditLogFilters = {},
  ) => {
    const query = new URLSearchParams({ limit: '50' });
    if (cursor) query.set('cursor', cursor);
    for (const [key, value] of Object.entries(filters)) {
      if (value) query.set(key, value);
    }
    return apiClient.get<AuditLogPage>(
      `/servers/${encodeURIComponent(serverId)}/audit-log?${query}`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    );
  },
  getAuditLogParticipants: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<AuditLogParticipants>(
      `/servers/${encodeURIComponent(serverId)}/audit-log/participants`,
      { headers: getAuthHeaders(), signal, cache: 'no-store' },
    ),
  listBans: (serverId: string, cursor?: string, signal?: AbortSignal) => {
    const searchParams = new URLSearchParams({ limit: '50' });
    if (cursor) searchParams.set('cursor', cursor);

    return apiClient.get<ServerBansPage>(
      `/servers/${encodeURIComponent(serverId)}/bans?${searchParams.toString()}`,
      { headers: getAuthHeaders(), signal },
    );
  },
  revokeBan: (serverId: string, userId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/bans/${encodeURIComponent(userId)}`,
      { headers: getAuthHeaders() },
    ),

  /** Cualquier miembro. 409 con code REPORT_ALREADY_PENDING si ya reportó ese contenido. */
  createReport: (serverId: string, input: CreateReportInput) =>
    apiClient.post<ServerReport>(`/servers/${encodeURIComponent(serverId)}/reports`, input, {
      headers: getAuthHeaders(),
    }),
  /** Solo moderadores (owner o ADMINISTRATOR). Más nuevos primero. */
  listReports: (
    serverId: string,
    status: ReportStatus = 'PENDING',
    cursor?: string,
    signal?: AbortSignal,
  ) => {
    const searchParams = new URLSearchParams({ status, limit: '50' });
    if (cursor) searchParams.set('cursor', cursor);

    return apiClient.get<ServerReportsPage>(
      `/servers/${encodeURIComponent(serverId)}/reports?${searchParams.toString()}`,
      { headers: getAuthHeaders(), signal },
    );
  },
  resolveReport: (serverId: string, reportId: string, status: ReportClosingStatus) =>
    apiClient.patch<ServerReport>(
      `/servers/${encodeURIComponent(serverId)}/reports/${encodeURIComponent(reportId)}`,
      { status },
      { headers: getAuthHeaders() },
    ),
};
