import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@discordia/core';
import type * as Core from '@discordia/core';

import { apiPremiumService } from './premium';

vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  getAuthHeaders: () => ({ Authorization: 'Bearer test-access' }),
}));

describe('Premium API via Gateway', () => {
  afterEach(() => vi.restoreAllMocks());
  it('consumes the real envelopes without a direct Billing URL', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: [] });
    expect(await apiPremiumService.listPlans()).toEqual([]);
    expect(get.mock.calls[0][0]).toBe('/billing/plans');
    expect(new Headers(get.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer test-access',
    );
    get.mockResolvedValueOnce({ data: { active: true, validUntil: '2026-12-01T00:00:00Z' } });
    expect(await apiPremiumService.getBenefits()).toMatchObject({ active: true });
    get.mockResolvedValueOnce({ data: null });
    expect(await apiPremiumService.getSubscription()).toBeNull();
  });
  it('sends the complete checkout input and the same idempotency key', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ data: { id: 'local', status: 'PENDING' } });
    const input = { planId: 'plan', payerEmail: 'buyer@example.com' };
    await apiPremiumService.startCheckout(input, 'checkout-key');
    expect(post.mock.calls[0][0]).toBe('/billing/me/premium/subscriptions');
    expect(post.mock.calls[0][1]).toEqual(input);
    expect(new Headers(post.mock.calls[0][2]?.headers).get('Idempotency-Key')).toBe('checkout-key');
  });
  it('preserves pending cancellation, sends no user or subscription ID, and propagates errors', async () => {
    const pending = {
      subscriptionId: 'local',
      renewalStatus: 'UNKNOWN',
      cancellation: { status: 'PENDING_VERIFICATION' },
    };
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: pending });
    expect(await apiPremiumService.cancelRenewal('cancel-key')).toEqual(pending);
    expect(post.mock.calls[0][0]).toBe('/billing/me/premium/subscription/cancel');
    expect(post.mock.calls[0][1]).toEqual({});
    expect(new Headers(post.mock.calls[0][2]?.headers).get('Idempotency-Key')).toBe('cancel-key');
    post.mockRejectedValueOnce(new Error('offline'));
    await expect(apiPremiumService.cancelRenewal('cancel-key')).rejects.toThrow('offline');
  });
});
