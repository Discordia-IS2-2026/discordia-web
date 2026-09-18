import { apiClient } from './client';
import { getStoredUser } from '../contexts/authStorage';
import type {
  Channel,
  CreateChannelInput,
  CreateServerInput,
  Server,
  ServerListResponse,
  ServerSummary,
  UpdateChannelInput,
} from '../types/server';

function getDemoAuthHeaders(): HeadersInit {
  const user = getStoredUser();

  if (!user) {
    throw new Error('Your demo session has expired. Log in again to continue.');
  }

  return {
    // Temporary direct-service identity until Users, JWT, and API Gateway are available.
    'X-User-Id': user.id,
  };
}

export const serversApi = {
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
};
