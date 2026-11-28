import { getAuthHeaders } from '../api/authHeaders';
import { apiClient } from '../api/client';
import type { BoostMutation, BoostQuote, ServerBoosts } from './types';

const boostsPath = (serverId: string) => `/servers/${encodeURIComponent(serverId)}/boosts`;

type BoostsListener = (boosts: ServerBoosts) => void;
const listeners = new Set<BoostsListener>();

/**
 * Avisa a quien muestra el nivel (cabecera del servidor) que cambió. Lo llama
 * boostsApi después de boostear o retirar, así no hace falta volver a pedirlo.
 */
export const onServerBoostsChanged = (listener: BoostsListener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const notify = (boosts: BoostMutation): BoostMutation => {
  for (const listener of listeners) listener(boosts);
  return boosts;
};

export const boostsApi = {
  get: async (serverId: string, signal?: AbortSignal) =>
    apiClient.get<ServerBoosts>(boostsPath(serverId), { headers: getAuthHeaders(), signal }),
  /** Gasta puntos del saldo: el precio lo decide billing. */
  boost: async (serverId: string) =>
    notify(
      await apiClient.post<BoostMutation>(boostsPath(serverId), undefined, {
        headers: getAuthHeaders(),
      }),
    ),
  /** Retira un boost propio. No reembolsa los puntos. */
  withdraw: async (serverId: string, boostId: string) =>
    notify(
      await apiClient.delete<BoostMutation>(
        `${boostsPath(serverId)}/${encodeURIComponent(boostId)}`,
        { headers: getAuthHeaders() },
      ),
    ),
  quote: async (signal?: AbortSignal): Promise<BoostQuote> =>
    (
      await apiClient.get<{ data: BoostQuote }>('/billing/me/boost-quote', {
        headers: getAuthHeaders(),
        signal,
      })
    ).data,
};
