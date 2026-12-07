import { beforeEach, expect, it } from 'vitest';
import {
  canStartAnother,
  clearPointIntent,
  credited,
  dismissPendingPointNotice,
  isPendingPointNoticeDismissed,
  pointNumber,
  pointPackageBonus,
  pointPrice,
  pointPurchaseMessage,
  readPointIntent,
  savePointIntent,
  observePointNotice,
  registerPointNoticeIntent,
  dismissSuccessPointNotice,
  isSuccessPointNoticeDismissed,
  latestPointNotice,
  pointNoticeStartedAt,
} from './pointStoreState';
import type { PointPurchase } from '../../services/api/points';
const id = '11111111-1111-4111-8111-111111111111';
const purchase: PointPurchase = {
  id,
  packageId: id,
  packageName: 'Paquete',
  points: '100',
  amountMinor: '100000',
  currency: 'ARS',
  status: 'PENDING_PAYMENT',
  createdAt: '2026-01-01T00:00:00Z',
  expiresAt: '2099-01-01T00:00:00Z',
  creditedAt: null,
  reviewRequired: false,
  checkout: null,
};
beforeEach(() => localStorage.clear());
it('persists visual dismissal per account and purchase without changing the financial intent', () => {
  const intent = { packageId: id, key: 'points-original', purchaseId: id };
  savePointIntent('alice', intent);
  dismissPendingPointNotice('alice', id);
  expect(isPendingPointNoticeDismissed('alice', id)).toBe(true);
  expect(isPendingPointNoticeDismissed('bob', id)).toBe(false);
  expect(isPendingPointNoticeDismissed('alice', '22222222-2222-4222-8222-222222222222')).toBe(
    false,
  );
  expect(readPointIntent('alice')).toEqual(intent);
});
it('intents survive reload, remain actor scoped and are not expired by client time', () => {
  const intent = { packageId: id, key: 'points-original', purchaseId: id };
  savePointIntent('alice', intent);
  expect(readPointIntent('alice')).toEqual(intent);
  expect(readPointIntent('bob')).toBeNull();
  clearPointIntent('alice');
  expect(readPointIntent('alice')).toBeNull();
});
it('tracks new and historical successes separately, without resurrecting either dismissal on stale snapshots', () => {
  const paid = {
    ...purchase,
    status: 'PAYMENT_CONFIRMED' as const,
    creditedAt: '2026-01-02T00:00:00Z',
  };
  expect(observePointNotice('alice', 'historical', paid)).toBe(false);
  expect(observePointNotice('alice', 'historical', purchase)).toBe(false);
  expect(observePointNotice('alice', 'historical', paid)).toBe(false);
  expect(observePointNotice('bob', 'observed-pending', purchase)).toBe(false);
  dismissPendingPointNotice('bob', id);
  expect(observePointNotice('bob', 'observed-pending', paid)).toBe(true);
  expect(isSuccessPointNoticeDismissed('bob', id)).toBe(false);
  dismissSuccessPointNotice('bob', id);
  observePointNotice('bob', 'observed-pending', purchase);
  expect(observePointNotice('bob', 'observed-pending', paid)).toBe(true);
  expect(isSuccessPointNoticeDismissed('bob', id)).toBe(true);
  expect(isPendingPointNoticeDismissed('bob', id)).toBe(true);
  expect(isSuccessPointNoticeDismissed('alice', id)).toBe(false);
  expect(pointNoticeStartedAt('alice', 'historical')).toBe(Date.parse(purchase.createdAt));
  registerPointNoticeIntent('charlie', 'issued');
  expect(observePointNotice('charlie', 'issued', paid)).toBe(true);
});
it('does not fall back to an older pending when the latest intention expires by time or is terminal', () => {
  const intent = { packageId: id, key: 'old', purchaseId: id };
  const old = { intent, purchase };
  const newest = {
    intent: { ...intent, key: 'new' },
    purchase: {
      ...purchase,
      createdAt: '2026-01-02T00:00:00Z',
      expiresAt: '2026-01-03T00:00:00Z',
    },
  };
  expect(latestPointNotice([old, newest], 'pending', Date.parse('2026-01-02T12:00:00Z'))).toBe(
    newest,
  );
  expect(
    latestPointNotice([old, newest], 'pending', Date.parse('2026-01-04T00:00:00Z')),
  ).toBeUndefined();
  for (const status of ['EXPIRED', 'FAILED', 'CANCELED', 'PAYMENT_CONFIRMED'] as const) {
    expect(
      latestPointNotice(
        [
          old,
          {
            ...newest,
            purchase: { ...newest.purchase, status, creditedAt: '2026-01-03T00:00:00Z' },
          },
        ],
        'pending',
      ),
    ).toBeUndefined();
  }
});
it('retains intention order across reload even if the latest detail fails to load', () => {
  const newest = {
    ...purchase,
    id: '22222222-2222-4222-8222-222222222222',
    createdAt: '2026-01-02T00:00:00Z',
  };
  observePointNotice('alice', 'new', newest);
  const older = { intent: { packageId: id, key: 'old', purchaseId: id }, purchase };
  const reloaded = {
    intent: { packageId: id, key: 'new', purchaseId: newest.id },
    noticeStartedAt: pointNoticeStartedAt('alice', 'new'),
    error: 'offline',
  };
  expect(latestPointNotice([older, reloaded], 'pending')).toBe(reloaded);
});
it('formats points and cents without losing integer precision', () => {
  expect(pointNumber('1200')).toBe('1.200');
  expect(pointPrice('100000', 'ARS')).toBe('ARS 1.000,00');
  expect(pointPrice('9223372036854775807', 'ARS')).toContain(',07');
});
it('derives bonus percentages from the real base rate, without mixing currencies or dividing by zero', () => {
  const base = {
    id,
    code: 'base',
    name: 'Base',
    points: '100',
    amountMinor: '100000',
    currency: 'ARS',
  };
  expect(pointPackageBonus(base, base)).toBeNull();
  expect(pointPackageBonus({ ...base, points: '550', amountMinor: '500000' }, base)).toBe('10');
  expect(pointPackageBonus({ ...base, points: '1200', amountMinor: '1000000' }, base)).toBe('20');
  expect(pointPackageBonus({ ...base, points: '2600', amountMinor: '2000000' }, base)).toBe('30');
  expect(pointPackageBonus({ ...base, points: '50' }, base)).toBeNull();
  expect(pointPackageBonus({ ...base, amountMinor: '0' }, base)).toBeNull();
  expect(pointPackageBonus({ ...base, currency: 'USD' }, base)).toBeNull();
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
