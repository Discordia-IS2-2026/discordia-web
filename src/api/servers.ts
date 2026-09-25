import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type {
  Category,
  CreateCategoryInput,
  Channel,
  CreateChannelInput,
  CreateServerInput,
  Server,
  ServerListResponse,
  ServerSummary,
  UpdateChannelInput,
} from '../types/server';

export const serversApi = {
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
  create: (input: CreateServerInput) =>
    apiClient.post<Server>('/servers', input, {
      headers: getAuthHeaders(),
    }),
  listChannels: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<Channel[]>(`/servers/${encodeURIComponent(serverId)}/channels`, {
      headers: getAuthHeaders(),
      signal,
    }),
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
};
