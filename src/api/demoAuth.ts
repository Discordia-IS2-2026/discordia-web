import { getStoredUser } from '../contexts/authStorage';
import { ApiError } from './client';

export function getDemoAuthHeaders(): HeadersInit {
  const user = getStoredUser();

  if (!user) {
    throw new ApiError('Session expired.', 401, null);
  }

  return {
    // Temporary direct-service identity until Users, JWT, and API Gateway are available.
    'X-User-Id': user.id,
  };
}
