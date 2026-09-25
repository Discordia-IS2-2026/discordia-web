import type { OwnershipTransfer, UserOwnershipTransfersResponse } from '../types/ownershipTransfer';
import { apiClient } from './client';
import { getAuthHeaders } from './authHeaders';

const transferPath = (serverId: string, transferId: string, action: string) =>
  `/servers/${encodeURIComponent(serverId)}/ownership-transfers/${encodeURIComponent(transferId)}/${action}`;

export const ownershipTransfersApi = {
  create: (serverId: string, recipientId: string) =>
    apiClient.post<OwnershipTransfer>(
      `/servers/${encodeURIComponent(serverId)}/ownership-transfers`,
      { recipientId },
      { headers: getAuthHeaders() },
    ),
  listMine: (signal?: AbortSignal) =>
    apiClient.get<UserOwnershipTransfersResponse>('/ownership-transfers/me', {
      headers: getAuthHeaders(),
      signal,
    }),
  accept: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'accept'), undefined, {
      headers: getAuthHeaders(),
    }),
  reject: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'reject'), undefined, {
      headers: getAuthHeaders(),
    }),
  cancel: (serverId: string, transferId: string) =>
    apiClient.post<OwnershipTransfer>(transferPath(serverId, transferId, 'cancel'), undefined, {
      headers: getAuthHeaders(),
    }),
};
