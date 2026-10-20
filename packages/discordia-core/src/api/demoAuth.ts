import { getStoredUser } from '../auth/authStorage';
import { ApiError } from './client';

export function getDemoAuthHeaders(): HeadersInit {
  const user = getStoredUser();

  if (!user) {
    throw new ApiError('La sesión expiró.', 401, null);
  }

  return {
    // Temporary direct-service identity until Users, JWT, and API Gateway are available.
    'X-User-Id': user.id,
  };
}
