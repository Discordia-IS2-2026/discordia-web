import { getAuthHeaders } from './authHeaders';
import { apiClient } from './client';
import type {
  FriendRelationship,
  FriendRequestResult,
  FriendRequestTarget,
  FriendsList,
} from '../types/friends';

const base = '/users/me/friends';
const user = (userId: string) => encodeURIComponent(userId.toLowerCase());

/** API de amigos de discordia-users (todo pasa por el gateway con el JWT). */
export const friendsApi = {
  list: (signal?: AbortSignal) =>
    apiClient.get<FriendsList>(base, { headers: getAuthHeaders(), signal, cache: 'no-store' }),
  relationship: (userId: string, signal?: AbortSignal) =>
    apiClient.get<{ user_id: string; status: FriendRelationship }>(`${base}/${user(userId)}`, {
      headers: getAuthHeaders(),
      signal,
      cache: 'no-store',
    }),
  /** 201 nueva, 200 ya enviada, o 200 `friends` si el otro ya me había mandado una. */
  sendRequest: (target: FriendRequestTarget) =>
    apiClient.post<FriendRequestResult>(
      `${base}/requests`,
      'username' in target ? { username: target.username } : { user_id: target.userId },
      { headers: getAuthHeaders() },
    ),
  accept: (userId: string) =>
    apiClient.post<FriendRequestResult>(`${base}/requests/${user(userId)}/accept`, undefined, {
      headers: getAuthHeaders(),
    }),
  /** Rechaza, cancela o elimina, según la relación. Idempotente. */
  remove: (userId: string) =>
    apiClient.delete<void>(`${base}/${user(userId)}`, { headers: getAuthHeaders() }),
};
