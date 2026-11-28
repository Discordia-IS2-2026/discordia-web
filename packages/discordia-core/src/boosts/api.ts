import { apiClient } from '../api/client';
import type { BoostMutation, BoostQuote, ServerBoosts } from './types';

const boostsPath = (serverId: string) => `/servers/${encodeURIComponent(serverId)}/boosts`;

export const boostsApi = {
  get: (serverId: string, signal?: AbortSignal) =>
    apiClient.get<ServerBoosts>(boostsPath(serverId), { signal }),
  /** Gasta puntos del saldo: el precio lo decide billing. */
  boost: (serverId: string) => apiClient.post<BoostMutation>(boostsPath(serverId)),
  /** Retira un boost propio. No reembolsa los puntos. */
  withdraw: (serverId: string, boostId: string) =>
    apiClient.delete<BoostMutation>(`${boostsPath(serverId)}/${encodeURIComponent(boostId)}`),
  quote: async (signal?: AbortSignal): Promise<BoostQuote> =>
    (await apiClient.get<{ data: BoostQuote }>('/billing/me/boost-quote', { signal })).data,
};
