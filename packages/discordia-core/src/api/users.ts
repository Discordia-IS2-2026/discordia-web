import { getAuthHeaders } from './authHeaders';
import { apiClient } from './client';
import type { PublicUser, PublicUserProfile } from '../types/user';

/** Tope de ids por request que acepta discordia-users en GET /users. */
export const MAX_USER_IDS_PER_REQUEST = 100;

export const usersApi = {
  getByIds: (ids: string[]) =>
    apiClient.get<PublicUser[]>(`/users?ids=${ids.map(encodeURIComponent).join(',')}`, {
      headers: getAuthHeaders(),
    }),
  /** Perfil publico individual: nombre, foto y descripcion. */
  getPublicProfile: (userId: string, signal?: AbortSignal) =>
    apiClient.get<PublicUserProfile>(`/users/${encodeURIComponent(userId)}`, {
      headers: getAuthHeaders(),
      signal,
      cache: 'no-store',
    }),
};