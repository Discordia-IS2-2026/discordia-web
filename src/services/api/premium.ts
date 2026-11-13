import { apiClient, getAuthHeaders } from '@discordia/core';

import type {
  PremiumBenefits,
  PremiumPlan,
  PremiumService,
  PremiumSubscription,
  PremiumCancellationResult,
} from '../types';

interface Envelope<T> {
  data: T;
}

/**
 * Premium contra discordia-billing a través del gateway, que valida el JWT y
 * pisa `x-user-id`. Billing no autentica por sí mismo: nunca se lo llama directo.
 */
export const apiPremiumService: PremiumService = {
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
