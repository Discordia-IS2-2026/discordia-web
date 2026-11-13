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
  it('sends a single read-only batch and rejects partial or duplicate results', async () => {
    const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
    const data = ids.map((userId) => ({ userId, premium: true }));
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data });
    expect(await apiPremiumService.getPublicBadges(ids)).toEqual(data);
    expect(post.mock.calls[0][0]).toBe('/billing/users/premium-badges');
    expect(post.mock.calls[0][1]).toEqual({ userIds: ids });
    expect(new Headers(post.mock.calls[0][2]?.headers).get('Authorization')).toBe(
      'Bearer test-access',
    );
    for (const invalid of [
      [],
      [data[0]],
      [data[0], data[0]],
      [{ userId: 'other', premium: true }, data[1]],
    ]) {
      post.mockResolvedValueOnce({ data: invalid });
      await expect(apiPremiumService.getPublicBadges(ids)).rejects.toThrow(/inválida/);
    }
  });
  it('reads only the requested public badge through the authenticated Gateway and validates its identity', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValue({ data: { userId: id, premium: true } });
    expect(await apiPremiumService.getPublicBadge(id)).toEqual({ userId: id, premium: true });
    expect(get.mock.calls[0][0]).toBe(`/billing/users/${id}/premium-badge`);
    expect(new Headers(get.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Bearer test-access',
    );
    for (const data of [
      { userId: 'other', premium: true },
      { userId: id, premium: 'true' },
      null,
    ]) {
      get.mockResolvedValueOnce({ data });
      await expect(apiPremiumService.getPublicBadge(id)).rejects.toThrow(/inválida/);
    }
  });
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
