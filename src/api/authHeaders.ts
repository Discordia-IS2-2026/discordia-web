import { getStoredSession } from '../contexts/authStorage';
import { ApiError } from './client';

export function getAuthHeaders(): HeadersInit {
  const session = getStoredSession();

  if (!session) {
    throw new ApiError('Session expired.', 401, null);
  }

  return { Authorization: `Bearer ${session.access_token}` };
}
