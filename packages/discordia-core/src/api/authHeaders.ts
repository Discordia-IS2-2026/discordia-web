import { getStoredSession } from '../auth/authStorage';
import { ApiError } from './client';

export function getAuthHeaders(): HeadersInit {
  const session = getStoredSession();

  if (!session) {
    throw new ApiError('La sesión expiró.', 401, null);
  }

  return { Authorization: `Bearer ${session.access_token}` };
}