import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { CreatedInvite, InvitePreview, JoinInviteResult } from '../types/invite';

export const invitesApi = {
  preview: (code: string, signal?: AbortSignal) =>
    apiClient.get<InvitePreview>(`/invites/${encodeURIComponent(code)}`, {
      headers: getAuthHeaders(),
      signal,
    }),
  join: (code: string) =>
    apiClient.post<JoinInviteResult>(`/invites/${encodeURIComponent(code)}/join`, undefined, {
      headers: getAuthHeaders(),
    }),
  create: (serverId: string) =>
    apiClient.post<CreatedInvite>(
      `/servers/${encodeURIComponent(serverId)}/invites`,
      {},
      {
        headers: getAuthHeaders(),
      },
    ),
};
