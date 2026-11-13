import { describe, expect, it } from 'vitest';

import { ApiError } from '@discordia/core';

import { addInterval, createMockPremiumService, MOCK_PREMIUM_PLANS } from './premium';

const [monthly, annual] = MOCK_PREMIUM_PLANS;
const input = { planId: monthly.id, payerEmail: 'luna@example.com' };

function clock(start = Date.parse('2026-11-12T12:00:00.000Z')) {
  let current = start;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

describe('servicio premium mock', () => {
  it('la misma Idempotency-Key devuelve el mismo intento (doble clic)', async () => {
    const service = createMockPremiumService();
    const first = await service.startCheckout(input, 'key-1');
    const second = await service.startCheckout(input, 'key-1');
    expect(second.id).toBe(first.id);
    expect(first.checkoutUrl).toContain('/premium/success');
  });

  it('con un intento abierto rechaza otro checkout como billing (409)', async () => {
    const service = createMockPremiumService();
    await service.startCheckout(input, 'key-1');
    await expect(service.startCheckout(input, 'key-2')).rejects.toMatchObject({
      status: 409,
      body: { code: 'PREMIUM_SUBSCRIPTION_EXISTS' },
    });
  });

  it('un plan inexistente responde PLAN_NOT_FOUND', async () => {
    const service = createMockPremiumService();
    await expect(
      service.startCheckout({ ...input, planId: 'nope' }, 'key-1'),
    ).rejects.toMatchObject({ status: 404, body: { code: 'PLAN_NOT_FOUND' } });
  });

  it('no da Premium hasta que "llega el webhook"', async () => {
    const time = clock();
    const service = createMockPremiumService({ webhookDelayMs: 3000, now: time.now });
    await service.startCheckout(input, 'key-1');

    expect(await service.getBenefits()).toEqual({ active: false, validUntil: null });
    expect((await service.getSubscription())?.status).toBe('PENDING');

    time.advance(3000);
    expect(await service.getBenefits()).toEqual({
      active: true,
      validUntil: '2026-12-12T12:00:03.000Z',
    });
    expect((await service.getSubscription())?.status).toBe('ACTIVE');
  });

  it('un pago rechazado deja la suscripción FAILED y vuelve por /premium/failure', async () => {
    const service = createMockPremiumService({ outcome: 'reject' });
    const started = await service.startCheckout(input, 'key-1');
    expect(started.checkoutUrl).toContain('/premium/failure');

    const subscription = await service.getSubscription();
    expect(subscription).toMatchObject({ status: 'FAILED', lastErrorCode: 'PAYMENT_REJECTED' });
    expect((await service.getBenefits()).active).toBe(false);
    // Después de un rechazo se puede volver a intentar.
    await expect(service.startCheckout(input, 'key-2')).resolves.toMatchObject({
      status: 'PENDING',
    });
  });

  it('un pago en efectivo queda pendiente', async () => {
    const service = createMockPremiumService({ outcome: 'pending' });
    expect((await service.startCheckout(input, 'key-1')).checkoutUrl).toContain('/premium/pending');
    expect((await service.getSubscription())?.status).toBe('PENDING');
  });

  it('persiste el estado para sobrevivir al redirect', async () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
    };
    await createMockPremiumService({ storage }).startCheckout(input, 'key-1');
    const afterRedirect = createMockPremiumService({ storage });
    expect((await afterRedirect.getBenefits()).active).toBe(true);
  });

  it('failNext hace fallar una sola vez', async () => {
    const service = createMockPremiumService({
      failNext: { getBenefits: new ApiError('caído', 503, null) },
    });
    await expect(service.getBenefits()).rejects.toMatchObject({ status: 503 });
    await expect(service.getBenefits()).resolves.toMatchObject({ active: false });
  });

  it('suma la periodicidad del plan en UTC', () => {
    expect(addInterval('2026-01-31T00:00:00.000Z', annual)).toBe('2027-01-31T00:00:00.000Z');
    expect(addInterval('2026-11-12T00:00:00.000Z', { frequency: 7, interval: 'DAYS' })).toBe(
      '2026-11-19T00:00:00.000Z',
    );
  });
});
