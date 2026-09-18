import { getStoredUser } from '../contexts/authStorage';

export function getDemoAuthHeaders(): HeadersInit {
  const user = getStoredUser();

  if (!user) {
    throw new Error('Your demo session has expired. Log in again to continue.');
  }

  return {
    // Temporary direct-service identity until Users, JWT, and API Gateway are available.
    'X-User-Id': user.id,
  };
}
