import { apiClient } from './client';
import { getStoredUser } from '../contexts/authStorage';
import type { CreateServerInput, Server } from '../types/server';

export const serversApi = {
  create: (input: CreateServerInput) => {
    const user = getStoredUser();

    if (!user) {
      throw new Error('Your demo session has expired. Log in again to create a server.');
    }

    return apiClient.post<Server>('/servers', input, {
      headers: {
        // Temporary direct-service identity until Users, JWT, and API Gateway are available.
        'X-User-Id': user.id,
      },
    });
  },
};
