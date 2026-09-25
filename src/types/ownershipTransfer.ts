export type OwnershipTransferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';

export interface OwnershipTransfer {
  id: string;
  serverId: string;
  fromOwnerId: string;
  toUserId: string;
  status: OwnershipTransferStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface UserOwnershipTransfer extends OwnershipTransfer {
  serverName: string;
  serverIconUrl: string | null;
}

export interface UserOwnershipTransfersResponse {
  data: UserOwnershipTransfer[];
}
