import { apiClient } from './client';
import { getDemoAuthHeaders } from './demoAuth';
import type {
  Category,
  CreateCategoryInput,
  Channel,
  CreateChannelInput,
  CreateServerInput,
  LeaveServerResponse,
  Server,
  ServerListResponse,
  ServerMembersPage,
  ServerSummary,
  UpdateChannelInput,
} from '../types/server';

export const serversApi = {
  listMembers: (serverId: string, cursor?: string, signal?: AbortSignal) => {
    const searchParams = new URLSearchParams({ limit: '50' });
    if (cursor) searchParams.set('cursor', cursor);

    return apiClient.get<ServerMembersPage>(
      `/servers/${encodeURIComponent(serverId)}/members?${searchParams.toString()}`,
      {
        headers: getDemoAuthHeaders(),
        signal,
      },
    );
  },
  leave: (serverId: string) =>
    apiClient.delete<LeaveServerResponse>(`/servers/${encodeURIComponent(serverId)}/members/me`, {
      headers: getDemoAuthHeaders(),
    }),
  delete: (serverId: string, confirmationName: string) =>
    apiClient.delete<void>(`/servers/${encodeURIComponent(serverId)}`, {
      headers: getDemoAuthHeaders(),
      body: { confirmationName },
    }),
  listCategories: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<Category[]>(`/servers/${encodeURIComponent(serverId)}/categories`, {
      headers: getDemoAuthHeaders(),
      signal,
    }),
  createCategory: (serverId: string, input: CreateCategoryInput) =>
    apiClient.post<Category>(`/servers/${encodeURIComponent(serverId)}/categories`, input, {
      headers: getDemoAuthHeaders(),
    }),
  list: async (signal?: AbortSignal): Promise<ServerSummary[]> => {
    const response = await apiClient.get<ServerListResponse>('/servers/me', {
      headers: getDemoAuthHeaders(),
      signal,
    });

    return response.data;
  },
  create: (input: CreateServerInput) =>
    apiClient.post<Server>('/servers', input, {
      headers: getDemoAuthHeaders(),
    }),
  listChannels: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<Channel[]>(`/servers/${encodeURIComponent(serverId)}/channels`, {
      headers: getDemoAuthHeaders(),
      signal,
    }),
  createChannel: (serverId: string, input: CreateChannelInput) =>
    apiClient.post<Channel>(`/servers/${encodeURIComponent(serverId)}/channels`, input, {
      headers: getDemoAuthHeaders(),
    }),
  updateChannel: (serverId: string, channelId: string, input: UpdateChannelInput) =>
    apiClient.patch<Channel>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`,
      input,
      { headers: getDemoAuthHeaders() },
    ),
  deleteChannel: (serverId: string, channelId: string) =>
    apiClient.delete<void>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`,
      { headers: getDemoAuthHeaders(), body: { confirm: true } },
    ),
};
