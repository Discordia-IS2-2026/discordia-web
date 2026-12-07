import { getAuthHeaders } from './authHeaders';
import { apiClient } from './client';
import type { FriendInvite, FriendInvitePreview, FriendRequestResult } from '../types/friends';

const code = (value: string) => encodeURIComponent(value);

/**
 * Links de invitación de amistad (discordia-users, US Amigos). Quien acepta un
 * link queda como amigo de quien lo creó al instante, sin solicitud pendiente.
 */
export const friendInvitesApi = {
  /** Mi link activo; lo crea si no tengo. Llamarlo de nuevo da el mismo. */
  mine: () =>
    apiClient.post<FriendInvite>('/users/me/friends/invites', undefined, {
      headers: getAuthHeaders(),
    }),
  /** Revoca todos mis links: el próximo `mine()` da uno nuevo. */
  revoke: () => apiClient.delete<void>('/users/me/friends/invites', { headers: getAuthHeaders() }),
  preview: (value: string, signal?: AbortSignal) =>
    apiClient.get<FriendInvitePreview>(`/users/friend-invites/${code(value)}`, {
      headers: getAuthHeaders(),
      signal,
      cache: 'no-store',
    }),
  accept: (value: string) =>
    apiClient.post<FriendRequestResult>(`/users/friend-invites/${code(value)}/accept`, undefined, {
      headers: getAuthHeaders(),
    }),
};
