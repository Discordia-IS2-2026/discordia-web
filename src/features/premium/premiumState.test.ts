import { describe, expect, it, vi } from 'vitest';

import { MOCK_PREMIUM_PLANS } from '../../services/mock/premium';
import type { PremiumSubscription } from '../../services/types';
import { derivePremium, INACTIVE_SNAPSHOT, pollPremium } from './premiumState';
import type { PremiumSnapshot } from './premiumState';

const [monthly] = MOCK_PREMIUM_PLANS;
const subscription = (status: PremiumSubscription['status']): PremiumSubscription => ({
  id: 'sub-1',
  planId: monthly.id,
  status,
  providerStatus: 'pending',
  checkoutUrl: 'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=1',
  amountMinor: monthly.amountMinor,
  currency: 'ARS',
  frequency: 1,
  interval: 'MONTHS',
  lastErrorCode: null,
  createdAt: '2026-11-12T00:00:00.000Z',
});
const noCoverage = { active: false, validUntil: null };

describe('derivePremium', () => {
  it('activo solo con la cobertura de billing, con plan y vencimiento', () => {
    const snapshot = derivePremium(
      { active: true, validUntil: '2026-12-12T00:00:00.000Z' },
      subscription('ACTIVE'),
      MOCK_PREMIUM_PLANS,
    );
    expect(snapshot).toMatchObject({
      phase: 'active',
      plan: { id: monthly.id },
      validUntil: '2026-12-12T00:00:00.000Z',
    });
  });

  it('ACTIVE sin cobertura (renovación demorada) no da Premium', () => {
    expect(derivePremium(noCoverage, subscription('ACTIVE'), []).phase).toBe('pending');
  });

  it.each(['CREATING', 'PENDING', 'RECONCILIATION_REQUIRED', 'PAUSED'] as const)(
    '%s sin cobertura queda pendiente',
    (status) => {
      expect(derivePremium(noCoverage, subscription(status), []).phase).toBe('pending');
    },
  );

  it('FAILED es un pago rechazado', () => {
    expect(derivePremium(noCoverage, subscription('FAILED'), []).phase).toBe('failed');
  });

  it.each(['CANCELED', 'EXPIRED'] as const)('%s o sin intento es inactivo', (status) => {
    expect(derivePremium(noCoverage, subscription(status), []).phase).toBe('inactive');
    expect(derivePremium(noCoverage, null, []).phase).toBe('inactive');
  });
});

describe('pollPremium', () => {
  const pending: PremiumSnapshot = { ...INACTIVE_SNAPSHOT, phase: 'pending' };
  const active: PremiumSnapshot = { ...INACTIVE_SNAPSHOT, phase: 'active' };
  const wait = vi.fn(async () => {});

  it('reintenta hasta que el webhook se refleja', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(active);
    await expect(pollPremium(load, { delaysMs: [0, 10, 10, 10], wait })).resolves.toBe(active);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('si se acaban los intentos devuelve pendiente', async () => {
    const load = vi.fn().mockResolvedValue(pending);
    await expect(pollPremium(load, { delaysMs: [0, 10, 10], wait })).resolves.toBe(pending);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('un error de red no corta el polling', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(active);
    await expect(pollPremium(load, { delaysMs: [0, 10], wait })).resolves.toBe(active);
  });

  it('si fallan todas, propaga el error', async () => {
    const load = vi.fn().mockRejectedValue(new Error('caído'));
    await expect(pollPremium(load, { delaysMs: [0, 10], wait })).rejects.toThrow('caído');
  });

  it('se puede cancelar al salir de la pantalla', async () => {
    const controller = new AbortController();
    const load = vi.fn().mockResolvedValue(pending);
    const polling = pollPremium(load, { delaysMs: [0, 60_000], signal: controller.signal });
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(polling).rejects.toMatchObject({ name: 'AbortError' });
  });
});
