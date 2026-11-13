import { apiClient } from '../api/client';
import { getAuthHeaders } from '../api/authHeaders';
import type {
  PremiumBenefits,
  PremiumCancellation,
  PremiumCancellationResult,
  PremiumPlan,
  PremiumRenewalStatus,
  PremiumSubscription,
  PublicPremiumBadge,
  StartCheckoutInput,
} from './types';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const nullableText = (value: unknown) => value === null || typeof value === 'string';
const date = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableDate = (value: unknown) => value === null || date(value);
const renewal = (value: unknown): value is PremiumRenewalStatus =>
  ['ENABLED', 'PAUSED', 'CANCELED', 'UNKNOWN'].some((status) => status === value);
const price = (value: Record<string, unknown>) =>
  typeof value.amountMinor === 'string' &&
  /^\d+$/.test(value.amountMinor) &&
  text(value.currency) &&
  Number.isSafeInteger(value.frequency) &&
  (value.frequency as number) > 0 &&
  (value.interval === 'MONTHS' || value.interval === 'DAYS');

/** Only individual hosted checkouts; never arbitrary redirects or plan checkouts. */
export function isPremiumCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      ['mercadopago.com.ar', 'www.mercadopago.com.ar'].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.pathname === '/subscriptions/checkout' &&
      url.searchParams.getAll('preapproval_id').length === 1 &&
      Boolean(url.searchParams.get('preapproval_id')?.trim()) &&
      !url.searchParams.has('preapproval_plan_id')
    );
  } catch {
    return false;
  }
}

const plan = (value: unknown): value is PremiumPlan =>
  record(value) && text(value.id) && text(value.code) && text(value.name) && price(value);
const cancellation = (value: unknown): value is PremiumCancellation =>
  record(value) &&
  text(value.id) &&
  ['PENDING_VERIFICATION', 'CONFIRMED', 'FAILED', 'REVIEW_REQUIRED'].some(
    (s) => s === value.status,
  ) &&
  date(value.requestedAt) &&
  nullableDate(value.confirmedAt) &&
  nullableText(value.lastErrorCode);
const benefits = (value: unknown): value is PremiumBenefits =>
  record(value) &&
  typeof value.active === 'boolean' &&
  nullableDate(value.validUntil) &&
  (!value.active || date(value.validUntil));
const subscription = (value: unknown): value is PremiumSubscription =>
  record(value) &&
  text(value.id) &&
  text(value.planId) &&
  price(value) &&
  [
    'CREATING',
    'PENDING',
    'RECONCILIATION_REQUIRED',
    'ACTIVE',
    'PAUSED',
    'CANCELED',
    'EXPIRED',
    'FAILED',
  ].some((status) => status === value.status) &&
  nullableText(value.providerStatus) &&
  nullableText(value.lastErrorCode) &&
  date(value.createdAt) &&
  (value.checkoutUrl === null || isPremiumCheckoutUrl(value.checkoutUrl)) &&
  (value.renewalStatus === undefined || renewal(value.renewalStatus)) &&
  (value.cancellation === undefined ||
    value.cancellation === null ||
    cancellation(value.cancellation));
const cancellationResult = (value: unknown): value is PremiumCancellationResult =>
  record(value) &&
  text(value.subscriptionId) &&
  renewal(value.renewalStatus) &&
  cancellation(value.cancellation) &&
  typeof value.premiumActive === 'boolean' &&
  nullableDate(value.validUntil) &&
  (!value.premiumActive || date(value.validUntil));
const badge = (value: unknown): value is PublicPremiumBadge =>
  record(value) && text(value.userId) && typeof value.premium === 'boolean';

function payload<T>(response: unknown, valid: (value: unknown) => value is T): T {
  if (!record(response) || !valid(response.data)) throw new Error('Respuesta de Billing inválida');
  return response.data;
}

const read = (signal?: AbortSignal) => ({
  headers: getAuthHeaders(),
  signal,
  cache: 'no-store' as const,
});
const mutation = (key: string) => {
  if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw new Error('Idempotency-Key inválida');
  const headers = new Headers(getAuthHeaders());
  headers.set('Idempotency-Key', key);
  return { headers };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function userId(value: string): string {
  if (!uuid.test(value)) throw new Error('userId inválido');
  return value.toLowerCase();
}

/** Authenticated Gateway requests only. No retries or financial decisions in this adapter. */
export const billingApi = {
  listPlans: async (signal?: AbortSignal): Promise<PremiumPlan[]> =>
    payload(
      await apiClient.get('/billing/plans', read(signal)),
      (value): value is PremiumPlan[] => Array.isArray(value) && value.every(plan),
    ),
  getBenefits: async (signal?: AbortSignal): Promise<PremiumBenefits> =>
    payload(await apiClient.get('/billing/me/premium/benefits', read(signal)), benefits),
  getSubscription: async (signal?: AbortSignal): Promise<PremiumSubscription | null> =>
    payload(
      await apiClient.get('/billing/me/premium/subscription', read(signal)),
      (value): value is PremiumSubscription | null => value === null || subscription(value),
    ),
  startCheckout: async (input: StartCheckoutInput, key: string): Promise<PremiumSubscription> =>
    payload(
      await apiClient.post('/billing/me/premium/subscriptions', input, mutation(key)),
      subscription,
    ),
  cancelRenewal: async (key: string): Promise<PremiumCancellationResult> =>
    payload(
      await apiClient.post('/billing/me/premium/subscription/cancel', {}, mutation(key)),
      cancellationResult,
    ),
  getPublicBadge: async (id: string, signal?: AbortSignal): Promise<PublicPremiumBadge> => {
    const expected = userId(id);
    return payload(
      await apiClient.get(`/billing/users/${expected}/premium-badge`, read(signal)),
      (value): value is PublicPremiumBadge => badge(value) && value.userId === expected,
    );
  },
  getPublicBadges: async (ids: string[], signal?: AbortSignal): Promise<PublicPremiumBadge[]> => {
    const expected = ids.map(userId);
    if (expected.length < 1 || expected.length > 100 || new Set(expected).size !== expected.length)
      throw new Error('Se requieren entre 1 y 100 usuarios distintos');
    return payload(
      await apiClient.post('/billing/users/premium-badges', { userIds: expected }, read(signal)),
      (value): value is PublicPremiumBadge[] =>
        Array.isArray(value) &&
        value.length === expected.length &&
        value.every((item, index) => badge(item) && item.userId === expected[index]),
    );
  },
};
