import type {
  OwnershipTransfer,
  ReportClosingStatus,
  ReportStatus,
  ServerBan,
  ServerMember,
  ServerReport,
  ServerRole,
  UserOwnershipTransfer,
} from '@discordia/core';

/** Página de un listado paginado por cursor, como lo devuelve discordia-servers. */
export interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

/** Resultado de una acción que todavía no tiene endpoint en el backend. */
export interface MockedResult {
  /** false: la acción se simuló y no se guardó en ningún lado. */
  persisted: boolean;
}

/**
 * Moderación de un servidor. Cada acción la autoriza discordia-servers (owner o
 * rol con ADMINISTRATOR, y jerarquía de roles): la UI solo muestra lo que el
 * backend permite y traduce sus errores.
 */
export interface ModerationService {
  listMembers(serverId: string, cursor?: string, signal?: AbortSignal): Promise<Page<ServerMember>>;
  /** Roles del servidor, del más alto al más bajo. */
  listRoles(serverId: string, signal?: AbortSignal): Promise<ServerRole[]>;
  listRoleMembers(
    serverId: string,
    roleId: string,
    signal?: AbortSignal,
  ): Promise<Page<ServerMember>>;
  listBans(serverId: string, cursor?: string, signal?: AbortSignal): Promise<Page<ServerBan>>;
  ban(serverId: string, userId: string, reason?: string): Promise<ServerBan>;
  unban(serverId: string, userId: string): Promise<void>;
  /**
   * Expulsar: hoy no existe en discordia-servers. Sería el mismo flujo que
   * vetar (quitar la membresía y emitir membership.revoked) sin crear el veto.
   */
  kick(serverId: string, userId: string): Promise<MockedResult>;
  /** La transferencia es una solicitud: el destinatario la acepta o la rechaza. */
  requestOwnershipTransfer(serverId: string, recipientId: string): Promise<OwnershipTransfer>;
  cancelOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  acceptOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  rejectOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  listMyOwnershipTransfers(signal?: AbortSignal): Promise<UserOwnershipTransfer[]>;
  listReports(
    serverId: string,
    status?: ReportStatus,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<Page<ServerReport>>;
  resolveReport(
    serverId: string,
    reportId: string,
    status: ReportClosingStatus,
  ): Promise<ServerReport>;
}

export interface Services {
  moderation: ModerationService;
}
