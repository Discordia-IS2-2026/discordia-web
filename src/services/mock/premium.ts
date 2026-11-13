import { ApiError } from '@discordia/core';

import type { PremiumBenefits, PremiumPlan, PremiumService, PremiumSubscription } from '../types';
import { delay } from './delay';

/** Qué hace "Mercado Pago" con el pago del mock. */
export type MockPremiumOutcome = 'approve' | 'pending' | 'reject';

/** Precios del prototipo de Figma. El catálogo real sale de GET /billing/plans. */
export const MOCK_PREMIUM_PLANS: PremiumPlan[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    code: 'premium-monthly',
    name: 'Mensual',
    amountMinor: '250000',
    currency: 'ARS',
    frequency: 1,
    interval: 'MONTHS',
  },
  {
    id: '00000000-0000-4000-8000-000000000012',
    code: 'premium-annual',
    name: 'Anual',
    amountMinor: '2500000',
    currency: 'ARS',
    frequency: 12,
    interval: 'MONTHS',
  },
];

/** Estados con los que billing rechaza otro checkout (su índice parcial). */
const OPEN_STATUSES = new Set([
  'CREATING',
  'PENDING',
  'RECONCILIATION_REQUIRED',
  'ACTIVE',
  'PAUSED',
]);

interface MockPremiumState {
  subscription: PremiumSubscription | null;
  /** Idempotency-Key → id del intento, como el replay de billing. */
  keys: Record<string, string>;
  /** Cuándo "llega el webhook" del pago (ms epoch). */
  settlesAt: number | null;
  paidUntil: string | null;
}

export interface MockPremiumOptions {
  /** Latencia de cada operación; 0 en los tests. */
  latencyMs?: number;
  outcome?: MockPremiumOutcome;
  /** Lo que tarda billing en enterarse del pago por webhook. */
  webhookDelayMs?: number;
  /** Persiste el estado (localStorage en desarrollo) para sobrevivir al redirect. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  storageKey?: string;
  now?: () => number;
  /** Hace fallar la próxima llamada a esa operación con este error. */
  failNext?: Partial<Record<keyof PremiumService, ApiError>>;
  plans?: PremiumPlan[];
  /** Base de la URL de retorno simulada (back_url). */
  origin?: string;
}

const emptyState = (): MockPremiumState => ({
  subscription: null,
  keys: {},
  settlesAt: null,
  paidUntil: null,
});

export function addInterval(iso: string, plan: Pick<PremiumPlan, 'frequency' | 'interval'>) {
  const date = new Date(iso);
  if (plan.interval === 'DAYS') date.setUTCDate(date.getUTCDate() + plan.frequency);
  else date.setUTCMonth(date.getUTCMonth() + plan.frequency);
  return date.toISOString();
}

const problem = (status: number, code: string, detail: string) =>
  new ApiError(detail, status, { detail, code });

/**
 * Billing en memoria: misma interfaz que la API para tests y para desarrollar
 * sin backend. El checkout "redirige" a la ruta de retorno que corresponde al
 * resultado y el pago se confirma recién `webhookDelayMs` después, como cuando
 * el webhook de MP tarda en llegar.
 */
export function createMockPremiumService({
  latencyMs = 0,
  outcome = 'approve',
  webhookDelayMs = 0,
  storage = null,
  storageKey = 'discordia.premium.mock',
  now = Date.now,
  failNext = {},
  plans = MOCK_PREMIUM_PLANS,
  origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
}: MockPremiumOptions = {}): PremiumService & {
  readonly state: MockPremiumState;
  reset(): void;
} {
  const pendingFailures = { ...failNext };
  let state = load();
  let sequence = 0;

  function load(): MockPremiumState {
    try {
      const raw = storage?.getItem(storageKey);
      return raw ? { ...emptyState(), ...(JSON.parse(raw) as MockPremiumState) } : emptyState();
    } catch {
      return emptyState();
    }
  }
  function save() {
    try {
      storage?.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Sin storage el mock sigue andando, solo que no sobrevive a recargar.
    }
  }

  async function run<T>(operation: keyof PremiumService, work: () => T): Promise<T> {
    await delay(latencyMs);
    const failure = pendingFailures[operation];
    if (failure) {
      delete pendingFailures[operation];
      throw failure;
    }
    return work();
  }

  /** El "webhook": confirma o rechaza el pago cuando pasó la demora. */
  function settle() {
    const subscription = state.subscription;
    if (!subscription || subscription.status !== 'PENDING' || state.settlesAt === null) return;
    if (now() < state.settlesAt || outcome === 'pending') return;
    if (outcome === 'approve') {
      subscription.status = 'ACTIVE';
      subscription.providerStatus = 'authorized';
      state.paidUntil = addInterval(new Date(now()).toISOString(), subscription);
    } else {
      subscription.status = 'FAILED';
      subscription.providerStatus = 'cancelled';
      subscription.lastErrorCode = 'PAYMENT_REJECTED';
    }
    state.settlesAt = null;
    save();
  }

  const returnPath = { approve: 'success', pending: 'pending', reject: 'failure' }[outcome];

  return {
    get state() {
      return state;
    },
    reset() {
      state = emptyState();
      save();
    },
    listPlans: () => run('listPlans', () => [...plans]),
    // Public profiles must never inherit the mock authenticated user's coverage.
    getPublicBadge: (userId) => run('getPublicBadge', () => ({ userId, premium: false })),
    getPublicBadges: (userIds) =>
      run('getPublicBadges', () => userIds.map((userId) => ({ userId, premium: false }))),
    getSubscription: () =>
      run('getSubscription', () => {
        settle();
        return state.subscription ? { ...state.subscription } : null;
      }),
    getBenefits: () =>
      run('getBenefits', (): PremiumBenefits => {
        settle();
        const active = state.paidUntil !== null && Date.parse(state.paidUntil) > now();
        return { active, validUntil: active ? state.paidUntil : null };
      }),
    cancelRenewal: (key) =>
      run('cancelRenewal', () => {
        if (!state.subscription) throw problem(404, 'SUBSCRIPTION_NOT_FOUND', 'No subscription');
        const confirmedAt = new Date(now()).toISOString();
        const cancellation =
          state.subscription.cancellation?.status === 'CONFIRMED'
            ? state.subscription.cancellation
            : {
                id: `mock-cancel-${key}`,
                status: 'CONFIRMED' as const,
                requestedAt: confirmedAt,
                confirmedAt,
                lastErrorCode: null,
              };
        state.subscription = {
          ...state.subscription,
          status: 'CANCELED',
          providerStatus: 'cancelled',
          renewalStatus: 'CANCELED',
          cancellation,
        };
        state.settlesAt = null;
        save();
        const active = state.paidUntil !== null && Date.parse(state.paidUntil) > now();
        return {
          subscriptionId: state.subscription.id,
          renewalStatus: 'CANCELED' as const,
          cancellation,
          premiumActive: active,
          validUntil: active ? state.paidUntil : null,
        };
      }),
    startCheckout: (input, idempotencyKey) =>
      run('startCheckout', () => {
        const replayed = state.keys[idempotencyKey];
        if (replayed && state.subscription?.id === replayed) return { ...state.subscription };
        if (state.subscription && OPEN_STATUSES.has(state.subscription.status))
          throw problem(409, 'PREMIUM_SUBSCRIPTION_EXISTS', 'An open subscription already exists');
        const plan = plans.find((item) => item.id === input.planId);
        if (!plan) throw problem(404, 'PLAN_NOT_FOUND', 'Plan not found');
        const id = `mock-sub-${now()}-${++sequence}`;
        const subscription: PremiumSubscription = {
          id,
          planId: plan.id,
          status: 'PENDING',
          providerStatus: 'pending',
          checkoutUrl: `${origin}/premium/${returnPath}?preapproval_id=${id}`,
          amountMinor: plan.amountMinor,
          currency: plan.currency,
          frequency: plan.frequency,
          interval: plan.interval,
          lastErrorCode: null,
          createdAt: new Date(now()).toISOString(),
        };
        state = {
          ...state,
          subscription,
          keys: { ...state.keys, [idempotencyKey]: id },
          settlesAt: now() + webhookDelayMs,
        };
        save();
        return { ...subscription };
      }),
  };
}
