import { apiClient } from './client';
import { getDemoAuthHeaders } from './demoAuth';
import type { CreatedInvite, InvitePreview, JoinInviteResult } from '../types/invite';

export const invitesApi = {
  preview: (code: string, signal?: AbortSignal) =>
    apiClient.get<InvitePreview>(`/invites/${encodeURIComponent(code)}`, {
      headers: getDemoAuthHeaders(),
      signal,
    }),
  join: (code: string) =>
    apiClient.post<JoinInviteResult>(`/invites/${encodeURIComponent(code)}/join`, undefined, {
      headers: getDemoAuthHeaders(),
    }),
  create: (serverId: string) =>
    apiClient.post<CreatedInvite>(
      `/servers/${encodeURIComponent(serverId)}/invites`,
      {},
      {
        headers: getDemoAuthHeaders(),
      },
    ),
};
