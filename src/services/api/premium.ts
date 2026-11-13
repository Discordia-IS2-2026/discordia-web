import { apiClient, getAuthHeaders } from '@discordia/core';

import type {
  PremiumBenefits,
  PremiumPlan,
  PremiumService,
  PremiumSubscription,
  PremiumCancellationResult,
  PublicPremiumBadge,
} from '../types';

interface Envelope<T> {
  data: T;
}

/**
 * Premium contra discordia-billing a través del gateway, que valida el JWT y
 * pisa `x-user-id`. Billing no autentica por sí mismo: nunca se lo llama directo.
 */
export const apiPremiumService: PremiumService = {
  getPublicBadges: async (userIds, signal) => {
    const ids = userIds.map((id) => id.toLowerCase());
    const result = await apiClient.post<Envelope<PublicPremiumBadge[]>>(
      '/billing/users/premium-badges',
      { userIds: ids },
      { headers: getAuthHeaders(), signal },
    );
    if (
      !Array.isArray(result?.data) ||
      result.data.length !== ids.length ||
      new Set(result.data.map((item) => item?.userId)).size !== ids.length ||
      result.data.some(
        (item) => !item || !ids.includes(item.userId) || typeof item.premium !== 'boolean',
      )
    )
      throw new Error('Respuesta de insignias Premium inválida');
    return result.data;
  },
  getPublicBadge: async (userId, signal) => {
    const result = await apiClient.get<Envelope<PublicPremiumBadge>>(
      `/billing/users/${encodeURIComponent(userId)}/premium-badge`,
      { headers: getAuthHeaders(), signal },
    );
    if (result?.data?.userId !== userId || typeof result.data.premium !== 'boolean')
      throw new Error('Respuesta de insignia Premium inválida');
    return result.data;
  },
  listPlans: async (signal) =>
    (
      await apiClient.get<Envelope<PremiumPlan[]>>('/billing/plans', {
        headers: getAuthHeaders(),
        signal,
      })
    ).data,
  getSubscription: async (signal) =>
    (
      await apiClient.get<Envelope<PremiumSubscription | null>>(
        '/billing/me/premium/subscription',
        { headers: getAuthHeaders(), signal },
      )
    ).data,
  getBenefits: async (signal) =>
    (
      await apiClient.get<Envelope<PremiumBenefits>>('/billing/me/premium/benefits', {
        headers: getAuthHeaders(),
        signal,
      })
    ).data,
  startCheckout: async (input, idempotencyKey) => {
    const headers = new Headers(getAuthHeaders());
    headers.set('Idempotency-Key', idempotencyKey);
    return (
      await apiClient.post<Envelope<PremiumSubscription>>(
        '/billing/me/premium/subscriptions',
        input,
        { headers },
      )
    ).data;
  },
  cancelRenewal: async (idempotencyKey) => {
    const headers = new Headers(getAuthHeaders());
    headers.set('Idempotency-Key', idempotencyKey);
    return (
      await apiClient.post<Envelope<PremiumCancellationResult>>(
        '/billing/me/premium/subscription/cancel',
        {},
        { headers },
      )
    ).data;
  },
};
