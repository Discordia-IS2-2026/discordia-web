import { ApiError } from '@discordia/core';
import type {
  OwnershipTransfer,
  ServerBan,
  ServerMember,
  ServerReport,
  ServerRole,
  UserOwnershipTransfer,
} from '@discordia/core';

import type { ModerationService } from '../types';
import { delay } from './delay';

export interface MockModerationData {
  members?: ServerMember[];
  bans?: ServerBan[];
  transfers?: UserOwnershipTransfer[];
  reports?: ServerReport[];
  roles?: ServerRole[];
  /** userIds de cada rol, por roleId. */
  roleMembers?: Record<string, string[]>;
  blockedWords?: string[];
}

export interface MockModerationOptions {
  /** Latencia de cada operación; 0 en los tests. */
  latencyMs?: number;
  /** Hace fallar la próxima llamada a esa operación con este error. */
  failNext?: Partial<Record<keyof ModerationService, ApiError>>;
  actorId?: string;
}

/**
 * Moderación en memoria: misma interfaz que la de la API, para tests y para
 * desarrollar la UI sin backend. Respeta las invariantes que valida servers
 * (no vetar dos veces, no levantar un veto inexistente, una sola transferencia
 * pendiente por servidor).
 */
export function createMockModerationService(
  data: MockModerationData = {},
  { latencyMs = 0, failNext = {}, actorId = 'mock-actor' }: MockModerationOptions = {},
): ModerationService & { readonly state: Required<MockModerationData> } {
  const state: Required<MockModerationData> = {
    members: [...(data.members ?? [])],
    bans: [...(data.bans ?? [])],
    transfers: [...(data.transfers ?? [])],
    reports: [...(data.reports ?? [])],
    roles: [...(data.roles ?? [])],
    roleMembers: { ...(data.roleMembers ?? {}) },
    blockedWords: [...(data.blockedWords ?? [])],
  };
  const pendingFailures = { ...failNext };
  let sequence = 0;

  async function run<T>(operation: keyof ModerationService, work: () => T): Promise<T> {
    await delay(latencyMs);
    const failure = pendingFailures[operation];
    if (failure) {
      delete pendingFailures[operation];
      throw failure;
    }
    return work();
  }

  const page = <T>(items: T[]) => ({ data: items, nextCursor: null });

  function resolveTransfer(transferId: string, status: OwnershipTransfer['status']) {
    const transfer = state.transfers.find((item) => item.id === transferId);
    if (!transfer) throw new ApiError('ownership transfer not found', 404, null);
    if (transfer.status !== 'PENDING')
      throw new ApiError('ownership transfer is no longer pending', 409, null);
    transfer.status = status;
    transfer.resolvedAt = new Date().toISOString();
    return transfer;
  }
  const notFound = (detail: string) => new ApiError(detail, 404, { detail });

  return {
    state,
    listMembers: () => run('listMembers', () => page(state.members)),
    listRoles: () =>
      run('listRoles', () => [...state.roles].sort((a, b) => b.position - a.position)),
    listRoleMembers: (_serverId, roleId) =>
      run('listRoleMembers', () =>
        page(
          state.members.filter((member) =>
            (state.roleMembers[roleId] ?? []).includes(member.userId),
          ),
        ),
      ),
    listBans: (serverId) =>
      run('listBans', () => page(state.bans.filter((ban) => ban.serverId === serverId))),
    ban: (serverId, userId, reason) =>
      run('ban', () => {
        const existing = state.bans.find(
          (ban) => ban.serverId === serverId && ban.userId === userId,
        );
        if (existing) return existing;
        const ban: ServerBan = {
          id: `ban-${++sequence}`,
          serverId,
          userId,
          bannedBy: actorId,
          reason: reason ?? null,
          createdAt: new Date().toISOString(),
        };
        state.bans.unshift(ban);
        state.members = state.members.filter((member) => member.userId !== userId);
        return ban;
      }),
    unban: (serverId, userId) =>
      run('unban', () => {
        const before = state.bans.length;
        state.bans = state.bans.filter(
          (ban) => !(ban.serverId === serverId && ban.userId === userId),
        );
        if (state.bans.length === before) throw notFound('ban not found');
      }),
    kick: (_serverId, membershipId) =>
      run('kick', () => {
        if (!state.members.some((member) => member.membershipId === membershipId))
          throw notFound('membership not found');
        state.members = state.members.filter((member) => member.membershipId !== membershipId);
      }),
    timeoutMember: (_serverId, membershipId, { durationSeconds }) =>
      run('timeoutMember', () => {
        const member = state.members.find((item) => item.membershipId === membershipId);
        if (!member) throw notFound('membership not found');
        const until = new Date(Date.now() + durationSeconds * 1000).toISOString();
        member.timedOutUntil = until;
        return { userId: member.userId, until };
      }),
    liftMemberTimeout: (_serverId, membershipId) =>
      run('liftMemberTimeout', () => {
        const member = state.members.find((item) => item.membershipId === membershipId);
        if (!member) throw notFound('membership not found');
        member.timedOutUntil = null;
      }),
    requestOwnershipTransfer: (serverId, recipientId) =>
      run('requestOwnershipTransfer', () => {
        if (state.transfers.some((item) => item.serverId === serverId && item.status === 'PENDING'))
          throw new ApiError('another ownership transfer is already pending', 409, null);
        const transfer: UserOwnershipTransfer = {
          id: `transfer-${++sequence}`,
          serverId,
          fromOwnerId: actorId,
          toUserId: recipientId,
          status: 'PENDING',
          createdAt: new Date().toISOString(),
          resolvedAt: null,
          serverName: 'Servidor',
          serverIconUrl: null,
        };
        state.transfers.unshift(transfer);
        return transfer as OwnershipTransfer;
      }),
    cancelOwnershipTransfer: (_serverId, transferId) =>
      run('cancelOwnershipTransfer', () => resolveTransfer(transferId, 'CANCELLED')),
    acceptOwnershipTransfer: (_serverId, transferId) =>
      run('acceptOwnershipTransfer', () => resolveTransfer(transferId, 'ACCEPTED')),
    rejectOwnershipTransfer: (_serverId, transferId) =>
      run('rejectOwnershipTransfer', () => resolveTransfer(transferId, 'REJECTED')),
    listMyOwnershipTransfers: () => run('listMyOwnershipTransfers', () => [...state.transfers]),
    listReports: (serverId, status = 'PENDING') =>
      run('listReports', () =>
        page(
          state.reports.filter(
            (report) => report.serverId === serverId && report.status === status,
          ),
        ),
      ),
    resolveReport: (_serverId, reportId, status) =>
      run('resolveReport', () => {
        const report = state.reports.find((item) => item.id === reportId);
        if (!report) throw notFound('report not found');
        report.status = status;
        report.resolvedBy = actorId;
        report.resolvedAt = new Date().toISOString();
        return report;
      }),
    getBlockedWords: () => run('getBlockedWords', () => [...state.blockedWords]),
    updateBlockedWords: (_serverId, words) =>
      run('updateBlockedWords', () => {
        state.blockedWords = [...words];
        return [...state.blockedWords];
      }),
  };
}
