import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient, ApiError } from '../api/client';
import { AUTH_SESSION_KEY } from '../auth/authStorage';
import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { billingApi, isPremiumCheckoutUrl } from './api';
import type { PremiumCancellationResult, PremiumPlan, PremiumSubscription } from './types';

const first = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const second = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const timestamp = '2026-11-13T12:00:00.000Z';
const url = 'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=contract';
const plan: PremiumPlan = {
  id: first,
  code: 'premium-monthly',
  name: 'Mensual',
  amountMinor: '999999',
  currency: 'ARS',
  frequency: 1,
  interval: 'MONTHS',
};
const subscription: PremiumSubscription = {
  id: second,
  planId: plan.id,
  status: 'PENDING',
  providerStatus: 'pending',
  checkoutUrl: url,
  amountMinor: plan.amountMinor,
  currency: 'ARS',
  frequency: 1,
  interval: 'MONTHS',
  createdAt: timestamp,
  lastErrorCode: null,
};
const cancelled: PremiumCancellationResult = {
  subscriptionId: second,
  renewalStatus: 'CANCELED',
  premiumActive: true,
  validUntil: '2026-12-13T12:00:00.000Z',
  cancellation: {
    id: first,
    status: 'CONFIRMED',
    requestedAt: timestamp,
    confirmedAt: timestamp,
    lastErrorCode: null,
  },
};

beforeEach(() => {
  const storage = createMemoryStorage();
  storage.setItem(
    AUTH_SESSION_KEY,
    JSON.stringify({ user: { id: first }, access_token: 'test-token' }),
  );
  configureDiscordia({
    apiUrl: 'https://gateway.test',
    messagingUrl: 'https://gateway.test',
    storage,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('reads the authenticated catalog, coverage and subscription through Gateway without HTTP caching', async () => {
  const controller = new AbortController();
  const get = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: [plan] })
    .mockResolvedValueOnce({ data: { active: true, validUntil: cancelled.validUntil } })
    .mockResolvedValueOnce({
      data: { ...subscription, renewalStatus: 'CANCELED', cancellation: cancelled.cancellation },
    })
    .mockResolvedValueOnce({ data: null });
  expect(await billingApi.listPlans(controller.signal)).toEqual([plan]);
  expect(await billingApi.getBenefits()).toEqual({
    active: true,
    validUntil: cancelled.validUntil,
  });
  expect(await billingApi.getSubscription()).toMatchObject({ renewalStatus: 'CANCELED' });
  expect(await billingApi.getSubscription()).toBeNull();
  expect(get.mock.calls.map(([path]) => path)).toEqual([
    '/billing/plans',
    '/billing/me/premium/benefits',
    '/billing/me/premium/subscription',
    '/billing/me/premium/subscription',
  ]);
  expect(get.mock.calls[0][1]).toEqual({
    headers: { Authorization: 'Bearer test-token' },
    signal: controller.signal,
    cache: 'no-store',
  });
});

it('preserves checkout DTOs and caller idempotency keys without automatically retrying mutations', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: subscription });
  const input = { planId: first, payerEmail: 'test@example.test' };
  expect(await billingApi.startCheckout(input, 'checkout-key')).toEqual(subscription);
  expect(post.mock.calls[0].slice(0, 2)).toEqual(['/billing/me/premium/subscriptions', input]);
  expect(new Headers(post.mock.calls[0][2]?.headers).get('Authorization')).toBe(
    'Bearer test-token',
  );
  expect(new Headers(post.mock.calls[0][2]?.headers).get('Idempotency-Key')).toBe('checkout-key');
  const error = new ApiError('uncertain', 503, { code: 'PROVIDER_UNAVAILABLE' });
  post.mockRejectedValueOnce(error);
  await expect(billingApi.cancelRenewal('cancel-key')).rejects.toBe(error);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[1][1]).toEqual({});
  expect(new Headers(post.mock.calls[1][2]?.headers).get('Idempotency-Key')).toBe('cancel-key');
});

it('accepts confirmed cancellation and real HTTP 202 pending verification without discarding paid coverage', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: cancelled }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            ...cancelled,
            renewalStatus: 'UNKNOWN',
            cancellation: {
              ...cancelled.cancellation,
              status: 'PENDING_VERIFICATION',
              confirmedAt: null,
            },
          },
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      ),
    );
  vi.stubGlobal('fetch', fetch);
  expect(await billingApi.cancelRenewal('confirmed')).toEqual(cancelled);
  expect(await billingApi.cancelRenewal('pending')).toMatchObject({
    premiumActive: true,
    validUntil: cancelled.validUntil,
    cancellation: { status: 'PENDING_VERIFICATION' },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('reads individual and batch badges with normalized IDs, authentication and abort support', async () => {
  const signal = new AbortController().signal;
  const get = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValue({ data: { userId: first, premium: true } });
  const badges = [
    { userId: first, premium: true },
    { userId: second, premium: false },
  ];
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: badges });
  expect(await billingApi.getPublicBadge(first.toUpperCase(), signal)).toEqual(badges[0]);
  expect(get).toHaveBeenCalledWith(
    `/billing/users/${first}/premium-badge`,
    expect.objectContaining({ signal, cache: 'no-store' }),
  );
  expect(await billingApi.getPublicBadges([first.toUpperCase(), second], signal)).toEqual(badges);
  expect(post).toHaveBeenCalledWith(
    '/billing/users/premium-badges',
    { userIds: [first, second] },
    expect.objectContaining({ signal, headers: { Authorization: 'Bearer test-token' } }),
  );
});

it('rejects invalid badge requests before HTTP instead of splitting or duplicating them', async () => {
  const post = vi.spyOn(apiClient, 'post');
  const get = vi.spyOn(apiClient, 'get');
  for (const ids of [[], [first, first.toUpperCase()], ['not-a-uuid'], Array(101).fill(first)])
    await expect(billingApi.getPublicBadges(ids)).rejects.toThrow();
  await expect(billingApi.getPublicBadge('../me')).rejects.toThrow();
  await expect(billingApi.cancelRenewal('')).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});

it('rejects missing, duplicate, foreign and malformed badge responses rather than borrowing eligibility', async () => {
  const post = vi.spyOn(apiClient, 'post');
  for (const data of [
    [],
    [{ userId: second, premium: true }],
    [{ userId: first, premium: 'true' }],
  ]) {
    post.mockResolvedValueOnce({ data });
    await expect(billingApi.getPublicBadges([first])).rejects.toThrow(
      'Respuesta de Billing inválida',
    );
  }
  post.mockResolvedValueOnce({
    data: [
      { userId: first, premium: true },
      { userId: first, premium: true },
    ],
  });
  await expect(billingApi.getPublicBadges([first, second])).rejects.toThrow();
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { userId: second, premium: true } });
  await expect(billingApi.getPublicBadge(first)).rejects.toThrow();
});

it('fails closed on malformed Billing responses without turning unknown coverage into inactive', async () => {
  const get = vi.spyOn(apiClient, 'get');
  for (const data of [
    undefined,
    { active: 'true', validUntil: null },
    { active: true, validUntil: null },
    { active: false, validUntil: 'invalid' },
  ]) {
    get.mockResolvedValueOnce({ data });
    await expect(billingApi.getBenefits()).rejects.toThrow('Respuesta de Billing inválida');
  }
  get.mockResolvedValueOnce({ data: [{ ...plan, frequency: 0 }] });
  await expect(billingApi.listPlans()).rejects.toThrow();
  get.mockResolvedValueOnce({ data: { ...subscription, checkoutUrl: 'https://evil.test' } });
  await expect(billingApi.getSubscription()).rejects.toThrow();
  vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { ...cancelled, premiumActive: 'true' } });
  await expect(billingApi.cancelRenewal('key')).rejects.toThrow();
});

it('allows only individual Mercado Pago hosted checkouts', () => {
  expect(isPremiumCheckoutUrl(url)).toBe(true);
  expect(isPremiumCheckoutUrl(url.replace('www.', ''))).toBe(true);
  for (const unsafe of [
    null,
    'javascript:alert(1)',
    url.replace('https:', 'http:'),
    url.replace('www.mercadopago.com.ar', 'www.mercadopago.com.ar.evil.test'),
    url.replace('www.', 'user:secret@www.'),
    `${url}#fragment`,
    `${url}&preapproval_id=other`,
    `${url}&preapproval_plan_id=plan`,
    url.replace('=contract', '='),
    url.replace('.ar/', '.ar:444/'),
    url.replace('/subscriptions/checkout', '/other'),
  ])
    expect(isPremiumCheckoutUrl(unsafe)).toBe(false);
});
