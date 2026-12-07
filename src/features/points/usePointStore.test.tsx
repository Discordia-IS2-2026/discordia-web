import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@discordia/core';
import { pointsApi } from '../../services/api/points';
import type { PointPurchase } from '../../services/api/points';
import {
  readPointIntents,
  saveIndependentPointIntent,
  savePointIntent,
  pointIntentPrefix,
} from './pointStoreState';
import { usePointStore } from './usePointStore';

const packageId = '22222222-2222-4222-8222-222222222222';
const idA = '11111111-1111-4111-8111-111111111111';
const idB = '33333333-3333-4333-8333-333333333333';
const idC = '44444444-4444-4444-8444-444444444444';
const purchase = (id: string, paid = false): PointPurchase => ({
  id,
  packageId,
  packageName: 'Paquete',
  points: '100',
  amountMinor: '100000',
  currency: 'ARS',
  status: paid ? 'PAYMENT_CONFIRMED' : 'PENDING_PAYMENT',
  creditedAt: paid ? new Date().toISOString() : null,
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 1800000).toISOString(),
  reviewRequired: false,
  checkout: {
    status: 'READY',
    checkoutUrl: paid
      ? null
      : 'https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORD123',
  },
});
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(pointsApi, 'packages').mockResolvedValue([]);
  vi.spyOn(pointsApi, 'wallet').mockResolvedValue({ balance: '0', version: '0' });
  vi.spyOn(pointsApi, 'movements').mockResolvedValue({ data: [], nextCursor: null });
  vi.spyOn(pointsApi, 'purchases').mockResolvedValue({ data: [], nextCursor: null });
  vi.spyOn(pointsApi, 'purchase').mockImplementation(async (id) => purchase(id));
  vi.spyOn(pointsApi, 'start').mockResolvedValue(purchase(idA));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('migrates the legacy intention without losing its key or other independent records', () => {
  savePointIntent('alice', { packageId, key: 'legacy', purchaseId: idA });
  saveIndependentPointIntent('alice', { packageId, key: 'other', purchaseId: idB });
  expect(readPointIntents('alice').map((i) => i.key)).toEqual(['other', 'legacy']);
  expect(localStorage.getItem('discordia.points.intent.v1:alice')).toBeNull();
  expect(readPointIntents('alice')).toHaveLength(2);
  expect(readPointIntents('bob')).toEqual([]);
});

it('creates independent pending purchases with distinct keys while duplicate clicks dispatch once', async () => {
  const first = deferred<PointPurchase>();
  vi.mocked(pointsApi.start)
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(purchase(idB));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  let done!: Promise<void>;
  act(() => {
    done = result.current.buy(packageId);
    void result.current.buy(packageId);
  });
  expect(pointsApi.start).toHaveBeenCalledOnce();
  const firstKey = readPointIntents('alice')[0].key;
  await act(async () => {
    first.resolve(purchase(idA));
    await done;
  });
  await act(async () => {
    await result.current.buy(packageId);
  });
  const intents = readPointIntents('alice');
  expect(intents).toHaveLength(2);
  expect(new Set(intents.map((i) => i.key)).size).toBe(2);
  expect(intents[0]).toEqual({ packageId, key: firstKey, purchaseId: idA });
  expect(intents[1].purchaseId).toBe(idB);
  expect(result.current.operations.map((r) => r.purchase?.id)).toEqual([idA, idB]);
  expect(pointsApi.start).toHaveBeenCalledTimes(2);
});

it('retries an ambiguous operation with its original key while a new intention gets another key', async () => {
  vi.mocked(pointsApi.start)
    .mockRejectedValueOnce(new Error('lost response'))
    .mockResolvedValueOnce(purchase(idB))
    .mockResolvedValueOnce(purchase(idA));
  const navigate = vi.fn();
  const first = renderHook(() => usePointStore('alice', navigate));
  await act(async () => {
    await first.result.current.buy(packageId);
  });
  const uncertain = readPointIntents('alice')[0];
  first.unmount();
  const { result } = renderHook(() => usePointStore('alice', navigate));
  await act(async () => {
    await result.current.buy(packageId);
  });
  await act(async () => {
    await result.current.retry(uncertain.key);
  });
  const keys = vi.mocked(pointsApi.start).mock.calls.map((c) => c[1]);
  expect(keys[0]).toBe(keys[2]);
  expect(keys[1]).not.toBe(keys[0]);
  expect(readPointIntents('alice')).toHaveLength(2);
  expect(result.current.operations.every((row) => row.purchase)).toBe(true);
});

it('deduplicates reads and isolates out-of-order results of different purchases', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  saveIndependentPointIntent('alice', { packageId, key: 'b', purchaseId: idB });
  const a = deferred<PointPurchase>(),
    b = deferred<PointPurchase>();
  vi.mocked(pointsApi.purchase).mockImplementation((id) => (id === idA ? a.promise : b.promise));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  let first!: Promise<PointPurchase | null>, duplicate!: Promise<PointPurchase | null>;
  act(() => {
    first = result.current.check('b');
    duplicate = result.current.check('b');
  });
  expect(first).toBe(duplicate);
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(2));
  await act(async () => {
    b.resolve(purchase(idB, true));
    await first;
  });
  await act(async () => {
    a.resolve(purchase(idA));
  });
  await waitFor(() => expect(result.current.operations.every((r) => r.purchase)).toBe(true));
  expect(result.current.operations.find((r) => r.intent.key === 'a')?.purchase?.status).toBe(
    'PENDING_PAYMENT',
  );
  expect(result.current.operations.find((r) => r.intent.key === 'b')?.purchase?.status).toBe(
    'PAYMENT_CONFIRMED',
  );
  expect(pointsApi.purchase).toHaveBeenCalledTimes(2);
});

it('does not let a slow previous purchase read replace a newly created checkout', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'old', purchaseId: idA });
  const old = deferred<PointPurchase>();
  vi.mocked(pointsApi.purchase).mockReturnValueOnce(old.promise);
  vi.mocked(pointsApi.start).mockResolvedValueOnce(purchase(idB));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  await act(async () => {
    await result.current.buy(packageId);
  });
  expect(result.current.operations[1].purchase?.id).toBe(idB);
  await act(async () => {
    old.resolve(purchase(idA));
  });
  await waitFor(() => expect(result.current.operations[0].purchase?.id).toBe(idA));
  expect(result.current.operations[1].purchase?.id).toBe(idB);
  expect(readPointIntents('alice')).toHaveLength(2);
});

it('recovers a purchase created by another tab during an existing sweep, without replacing it', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  const a = deferred<PointPurchase>();
  vi.mocked(pointsApi.purchase).mockImplementation((id) =>
    id === idA ? a.promise : Promise.resolve(purchase(id)),
  );
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  saveIndependentPointIntent('alice', { packageId, key: 'b', purchaseId: idB });
  act(() =>
    window.dispatchEvent(new StorageEvent('storage', { key: pointIntentPrefix('alice') + 'b' })),
  );
  await act(async () => {
    a.resolve(purchase(idA));
  });
  await waitFor(() =>
    expect(result.current.operations.find((r) => r.intent.key === 'b')?.purchase?.id).toBe(idB),
  );
  expect(pointsApi.purchase).toHaveBeenCalledTimes(2);
  expect(readPointIntents('alice')).toHaveLength(2);
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('bounds concurrent reads to two even when multiple cards are checked at once', async () => {
  [idA, idB, idC].forEach((id, i) =>
    saveIndependentPointIntent('alice', { packageId, key: String(i), purchaseId: id }),
  );
  const reads = new Map([idA, idB, idC].map((id) => [id, deferred<PointPurchase>()]));
  vi.mocked(pointsApi.purchase).mockImplementation((id) => reads.get(id)!.promise);
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledOnce());
  act(() => {
    void result.current.check('1');
    void result.current.check('2');
  });
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(2));
  await act(async () => {
    reads.get(idB)!.resolve(purchase(idB));
  });
  await waitFor(() => expect(pointsApi.purchase).toHaveBeenCalledTimes(3));
  await act(async () => {
    reads.get(idA)!.resolve(purchase(idA));
    reads.get(idC)!.resolve(purchase(idC));
  });
});

it('reloads known IDs with GET only and never replays an unknown checkout automatically', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  saveIndependentPointIntent('alice', { packageId, key: 'b', purchaseId: idB });
  saveIndependentPointIntent('alice', { packageId, key: 'unknown' });
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(result.current.operations.filter((r) => r.purchase)).toHaveLength(2));
  expect(result.current.operations).toHaveLength(3);
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(pointsApi.purchase).toHaveBeenCalledTimes(2);
});

it('honors a shared Retry-After immediately during a sweep and allows recovery after the cooldown', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  saveIndependentPointIntent('alice', { packageId, key: 'b', purchaseId: idB });
  vi.mocked(pointsApi.purchase).mockRejectedValueOnce(new ApiError('limited', 429, {}, 3));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(result.current.retryAt).toBeGreaterThan(Date.now()));
  await act(async () => {
    await result.current.checkAll();
    await result.current.buy(packageId);
  });
  expect(pointsApi.purchase).toHaveBeenCalledOnce();
  expect(pointsApi.start).not.toHaveBeenCalled();
  vi.spyOn(Date, 'now').mockReturnValue(result.current.retryAt + 1);
  await act(async () => {
    await result.current.checkAll();
  });
  expect(pointsApi.purchase).toHaveBeenCalledTimes(3);
  expect(result.current.operations.every((row) => row.purchase)).toBe(true);
});

it('does not let an older pending read remove an already confirmed accreditation', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  vi.mocked(pointsApi.purchase)
    .mockResolvedValueOnce(purchase(idA, true))
    .mockResolvedValue(purchase(idA));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() =>
    expect(result.current.operations[0].purchase?.status).toBe('PAYMENT_CONFIRMED'),
  );
  await act(async () => {
    await result.current.check('a');
  });
  expect(result.current.operations[0].purchase?.status).toBe('PAYMENT_CONFIRMED');
  expect(result.current.operations[0].purchase?.creditedAt).not.toBeNull();
});

it('never erases a purchase ID learned by another tab when a stale intention is persisted', () => {
  saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idA });
  saveIndependentPointIntent('alice', { packageId, key: 'a' });
  expect(readPointIntents('alice')[0].purchaseId).toBe(idA);
  expect(() =>
    saveIndependentPointIntent('alice', { packageId, key: 'a', purchaseId: idB }),
  ).toThrow();
  expect(readPointIntents('alice')[0].purchaseId).toBe(idA);
});

it('recovers purchases from another device across pages with original keys and no per-purchase GET or automatic POST', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'unknown-local' });
  vi.mocked(pointsApi.purchases)
    .mockResolvedValueOnce({
      data: [{ ...purchase(idA), idempotencyKey: 'remote-a' }],
      nextCursor: 'page2',
    })
    .mockResolvedValueOnce({
      data: [{ ...purchase(idB), idempotencyKey: 'remote-b' }],
      nextCursor: null,
    });
  const navigate = vi.fn();
  const { result } = renderHook(() => usePointStore('alice', navigate));
  await waitFor(() => expect(result.current.discovering).toBe(false));
  expect(result.current.operations).toHaveLength(3);
  expect(vi.mocked(pointsApi.purchases).mock.calls.map((c) => c[0])).toEqual([null, 'page2']);
  expect(pointsApi.purchase).not.toHaveBeenCalled();
  expect(pointsApi.start).not.toHaveBeenCalled();
  expect(readPointIntents('alice')).toEqual(
    expect.arrayContaining([
      { packageId, key: 'remote-a', purchaseId: idA },
      { packageId, key: 'remote-b', purchaseId: idB },
      { packageId, key: 'unknown-local' },
    ]),
  );
  act(() => result.current.continuePayment('remote-a'));
  expect(navigate).toHaveBeenCalledWith(purchase(idA).checkout!.checkoutUrl);
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('recovers a lost POST response by its original key and retries an uncertain remote checkout with that same key', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'lost-response' });
  vi.mocked(pointsApi.purchases).mockResolvedValue({
    data: [
      {
        ...purchase(idA),
        checkout: { status: 'UNCERTAIN', checkoutUrl: null },
        idempotencyKey: 'lost-response',
      },
    ],
    nextCursor: null,
  });
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(result.current.discovering).toBe(false));
  expect(result.current.operations).toHaveLength(1);
  expect(readPointIntents('alice')[0]).toEqual({
    packageId,
    key: 'lost-response',
    purchaseId: idA,
  });
  expect(pointsApi.start).not.toHaveBeenCalled();
  await act(async () => {
    await result.current.retry('lost-response');
  });
  expect(pointsApi.start).toHaveBeenCalledWith(packageId, 'lost-response', expect.any(AbortSignal));
});

it('keeps known purchases and local uncertain intentions on a failed page, allowing a read-only retry', async () => {
  saveIndependentPointIntent('alice', { packageId, key: 'uncertain' });
  vi.mocked(pointsApi.purchases)
    .mockResolvedValueOnce({
      data: [{ ...purchase(idA), idempotencyKey: 'a' }],
      nextCursor: 'page2',
    })
    .mockRejectedValueOnce(new Error('offline'));
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(result.current.purchasesError).toBeTruthy());
  expect(result.current.operations).toHaveLength(2);
  expect(result.current.operations.find((r) => r.intent.key === 'a')?.purchase?.id).toBe(idA);
  vi.mocked(pointsApi.purchases).mockResolvedValue({
    data: [{ ...purchase(idA, true), idempotencyKey: 'a' }],
    nextCursor: null,
  });
  await act(async () => {
    await result.current.checkAll();
  });
  expect(result.current.purchasesError).toBeNull();
  expect(
    result.current.operations.find((r) => r.intent.key === 'a')?.purchase?.creditedAt,
  ).not.toBeNull();
  expect(readPointIntents('alice').some((i) => i.key === 'uncertain' && !i.purchaseId)).toBe(true);
  expect(pointsApi.start).not.toHaveBeenCalled();
});

it('ignores an old list snapshot after a newer detail response or checkout creation', async () => {
  vi.mocked(pointsApi.purchases).mockResolvedValue({
    data: [{ ...purchase(idA), idempotencyKey: 'a' }],
    nextCursor: null,
  });
  const { result } = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(result.current.discovering).toBe(false));
  const old = deferred<Awaited<ReturnType<typeof pointsApi.purchases>>>();
  vi.mocked(pointsApi.purchases).mockReturnValueOnce(old.promise);
  let sync!: Promise<boolean>;
  act(() => {
    sync = result.current.checkAll();
  });
  vi.mocked(pointsApi.purchase).mockResolvedValueOnce({
    ...purchase(idA),
    checkout: { status: 'UNCERTAIN', checkoutUrl: null },
  });
  await act(async () => {
    await result.current.check('a');
  });
  await act(async () => {
    old.resolve({ data: [{ ...purchase(idA), idempotencyKey: 'a' }], nextCursor: null });
    await sync;
  });
  expect(result.current.operations[0].purchase?.checkout?.status).toBe('UNCERTAIN');
  expect(result.current.operations[0].purchase?.checkout?.checkoutUrl).toBeNull();
});

it('discards a list from a logged-out session instead of storing it for the next account', async () => {
  const old = deferred<Awaited<ReturnType<typeof pointsApi.purchases>>>();
  vi.mocked(pointsApi.purchases)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValue({ data: [], nextCursor: null });
  const alice = renderHook(() => usePointStore('alice', vi.fn()));
  await waitFor(() => expect(pointsApi.purchases).toHaveBeenCalledOnce());
  alice.unmount();
  const bob = renderHook(() => usePointStore('bob', vi.fn()));
  await act(async () => {
    old.resolve({ data: [{ ...purchase(idA), idempotencyKey: 'a' }], nextCursor: null });
  });
  await waitFor(() => expect(bob.result.current.discovering).toBe(false));
  expect(bob.result.current.operations).toEqual([]);
  expect(readPointIntents('alice')).toEqual([]);
  expect(readPointIntents('bob')).toEqual([]);
});
