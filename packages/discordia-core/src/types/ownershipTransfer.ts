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

/**
 * Socket de notificaciones: una transferencia cambió (pedida, aceptada, rechazada o
 * cancelada). Les llega a los dos usuarios. Es solo un aviso: la lista se vuelve a
 * pedir a GET /ownership-transfers/me.
 */
export interface OwnershipTransferUpdatedEvent {
  transferId: string;
  serverId: string;
  status: OwnershipTransferStatus;
  /**
   * Solo con CANCELLED: OWNER, RECIPIENT_LEFT, RECIPIENT_KICKED, RECIPIENT_BANNED o
   * SERVER_DELETED (puede llegar uno nuevo). null en los demás.
   */
  reason: string | null;
  /** Avisos de transferencia sin leer de quien lo recibe (el punto de la campana). */
  unreadCount: number;
}

/** Socket de notificaciones: se marcaron leídos los avisos de transferencia (otra pestaña). */
export interface OwnershipTransferReadStateEvent {
  unreadCount: number;
}
