import type { OwnershipTransfer, UserOwnershipTransfersResponse } from '../types/ownershipTransfer';
import { apiClient } from './client';
import { getDemoAuthHeaders } from './demoAuth';

const transferPath = (serverId: string, transferId: string, action: string) =>
  `/servers/${encodeURIComponent(serverId)}/ownership-transfers/${encodeURIComponent(transferId)}/${action}`;

export const ownershipTransfersApi = {
  create: (serverId: string, recipientId: string) =>
    apiClient.post<OwnershipTransfer>(
      `/servers/${encodeURIComponent(serverId)}/ownership-transfers`,
      { recipientId },
      { headers: getDemoAuthHeaders() },
    ),
  listMine: (signal?: AbortSignal) =>
    apiClient.get<UserOwnershipTransfersResponse>('/ownership-transfers/me', {
      headers: getDemoAuthHeaders(),
      signal,
    }),
  accept: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'accept'), undefined, {
      headers: getDemoAuthHeaders(),
    }),
  reject: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'reject'), undefined, {
      headers: getDemoAuthHeaders(),
    }),
  cancel: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'cancel'), undefined, {
      headers: getDemoAuthHeaders(),
    }),
};
