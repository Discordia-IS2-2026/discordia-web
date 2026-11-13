import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';
import type { PlatformStatusResponse } from '../types/platformStatus';

export async function getPlatformStatus(signal?: AbortSignal): Promise<PlatformStatusResponse> {
  return apiClient.get<PlatformStatusResponse>('/platform/status', {
    headers: getAuthHeaders(),
    signal,
  });
}
