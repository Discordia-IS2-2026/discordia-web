import { ownershipTransfersApi, serversApi } from '@discordia/core';

import type { ModerationService } from '../types';

/** Moderación contra discordia-servers a través del gateway. */
export const apiModerationService: ModerationService = {
  listMembers: (serverId, cursor, signal) => serversApi.listMembers(serverId, cursor, signal),
  listRoles: async (serverId, signal) => (await serversApi.listRoles(serverId, signal)).data,
  listRoleMembers: (serverId, roleId, signal) =>
    serversApi.listRoleMembers(serverId, roleId, undefined, signal),
  listBans: (serverId, cursor, signal) => serversApi.listBans(serverId, cursor, signal),
  ban: (serverId, userId, reason) => serversApi.banMember(serverId, userId, reason),
  unban: (serverId, userId) => serversApi.revokeBan(serverId, userId),
  kick: (serverId, membershipId) => serversApi.kickMember(serverId, membershipId),
  timeoutMember: (serverId, membershipId, input) =>
    serversApi.timeoutMember(serverId, membershipId, input),
  liftMemberTimeout: (serverId, membershipId) =>
    serversApi.liftMemberTimeout(serverId, membershipId),
  requestOwnershipTransfer: (serverId, recipientId) =>
    ownershipTransfersApi.create(serverId, recipientId),
  cancelOwnershipTransfer: (serverId, transferId) =>
    ownershipTransfersApi.cancel(serverId, transferId),
  acceptOwnershipTransfer: (serverId, transferId) =>
    ownershipTransfersApi.accept(serverId, transferId),
  rejectOwnershipTransfer: (serverId, transferId) =>
    ownershipTransfersApi.reject(serverId, transferId),
  listMyOwnershipTransfers: async (signal) => (await ownershipTransfersApi.listMine(signal)).data,
  listReports: (serverId, status, cursor, signal) =>
    serversApi.listReports(serverId, status, cursor, signal),
  resolveReport: (serverId, reportId, status) =>
    serversApi.resolveReport(serverId, reportId, status),
  getBlockedWords: async (serverId, signal) =>
    (await serversApi.getWordFilter(serverId, signal)).words,
  updateBlockedWords: async (serverId, words) =>
    (await serversApi.updateWordFilter(serverId, words)).words,
};
