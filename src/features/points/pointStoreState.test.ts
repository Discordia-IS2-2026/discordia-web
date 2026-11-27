import { beforeEach, expect, it } from 'vitest';
import {
  canStartAnother,
  clearPointIntent,
  credited,
  pointNumber,
  pointPrice,
  pointPurchaseMessage,
  readPointIntent,
  savePointIntent,
} from './pointStoreState';
import type { PointPurchase } from '../../services/api/points';
const id = '11111111-1111-4111-8111-111111111111';
beforeEach(() => localStorage.clear());
it('intents survive reload, remain actor scoped and are not expired by client time', () => {
  const intent = { packageId: id, key: 'points-original', purchaseId: id };
  savePointIntent('alice', intent);
  expect(readPointIntent('alice')).toEqual(intent);
  expect(readPointIntent('bob')).toBeNull();
  clearPointIntent('alice');
  expect(readPointIntent('alice')).toBeNull();
});
it('formats points and cents without losing integer precision', () => {
  expect(pointNumber('1200')).toBe('1.200');
  expect(pointPrice('100000', 'ARS')).toBe('ARS 1.000,00');
  expect(pointPrice('9223372036854775807', 'ARS')).toContain(',07');
});
it('only confirmed accreditation is success; uncertain/review states never invite a duplicate', () => {
  const p = {
    status: 'PAYMENT_CONFIRMED',
    creditedAt: null,
    reviewRequired: false,
    checkout: null,
  } as PointPurchase;
  expect(credited(p)).toBe(false);
  expect(canStartAnother(p)).toBe(false);
  expect(credited({ ...p, creditedAt: new Date().toISOString() })).toBe(true);
  for (const status of ['PREPARED', 'CREATING', 'UNCERTAIN', 'REVIEW_REQUIRED'] as const) {
    const pending = {
      ...p,
      status: 'PENDING_PAYMENT' as const,
      reviewRequired: status === 'REVIEW_REQUIRED',
      checkout: { status, checkoutUrl: null },
    };
    expect(canStartAnother(pending)).toBe(false);
    expect(pointPurchaseMessage(pending)).not.toContain('acreditados');
  }
  for (const status of ['EXPIRED', 'FAILED', 'CANCELED'] as const) {
    expect(canStartAnother({ ...p, status })).toBe(true);
    expect(pointPurchaseMessage({ ...p, status })).not.toContain('acreditados');
  }
});
