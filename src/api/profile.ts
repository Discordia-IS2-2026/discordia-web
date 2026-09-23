import { apiClient } from './client';
import { getStoredSession } from '../contexts/authStorage';
import type { UpdateProfileInput, UserProfile } from '../types/profile';

function authHeaders(): HeadersInit {
  const session = getStoredSession();

  if (!session) {
    throw new Error('No hay una sesion activa.');
  }

  return { Authorization: `Bearer ${session.access_token}` };
}

export const profileApi = {
  getMe: () => apiClient.get<UserProfile>('/users/me', { headers: authHeaders() }),
  updateMe: (input: UpdateProfileInput) =>
    apiClient.put<UserProfile>('/users/me', input, { headers: authHeaders() }),
};
