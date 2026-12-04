import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@discordia/core';
import { pointsApi, isPointCheckoutUrl } from '../../services/api/points';
import type {
  PointMovement,
  PointPackage,
  PointPurchase,
  PointWallet,
} from '../../services/api/points';
import {
  credited,
  pointErrorMessage,
  pointIntentPrefix,
  readPointIntents,
  saveIndependentPointIntent,
  observePointNotice,
  registerPointNoticeIntent,
  pointNoticeStartedAt,
} from './pointStoreState';
import type { PointIntent } from './pointStoreState';
import { CheckoutWindowError, reserveCheckoutWindow } from '../../lib/checkoutWindow';
import { onAppResume } from '../../lib/onAppResume';

export interface PointOperation {
  intent: PointIntent;
  purchase?: PointPurchase;
  error?: string;
  checking?: boolean;
  creating?: boolean;
  retryAt?: number;
  noticeStartedAt?: number;
  successNotice?: boolean;
}
const payable = (p?: PointPurchase) =>
  p?.status === 'PENDING_PAYMENT' &&
  !p.reviewRequired &&
  p.checkout?.status === 'READY' &&
  Date.parse(p.expiresAt) > Date.now() &&
  isPointCheckoutUrl(p.checkout.checkoutUrl);
const creditedIfKnown = (row: PointOperation) => !!row.purchase && credited(row.purchase);
export const recoverablePointOperation = (row: PointOperation) =>
  !row.purchase ||
  (row.purchase.status === 'PENDING_PAYMENT' &&
    !row.purchase.reviewRequired &&
    Date.parse(row.purchase.expiresAt) > Date.now() &&
    (!row.purchase.checkout ||
      ['PREPARED', 'CREATING', 'UNCERTAIN'].includes(row.purchase.checkout.status)));

export function usePointStore(actor: string, navigateTo?: (url: string) => void) {
  const initial = useRef<{ rows: PointOperation[]; error: string | null } | null>(null);
  if (!initial.current) {
    try {
      initial.current = {
        rows: readPointIntents(actor).map((intent) => ({
          intent,
          noticeStartedAt: pointNoticeStartedAt(actor, intent.key),
        })),
        error: null,
      };
    } catch {
      initial.current = {
        rows: [],
        error:
          'No pudimos recuperar los intentos guardados. Habilitá el almacenamiento local antes de comprar; no borres los datos si tenés un pago pendiente.',
      };
    }
  }
  const [operations, setOperations] = useState(initial.current.rows);
  const rows = useRef(operations);
  const [storageError, setStorageError] = useState(initial.current.error);
  const [error, setError] = useState<string | null>(null);
  const [packages, setPackages] = useState<PointPackage[]>([]);
  const [wallet, setWallet] = useState<PointWallet | null>(null);
  const [movements, setMovements] = useState<PointMovement[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [readErrors, setReadErrors] = useState<string[]>([]);
  const [purchasesError, setPurchasesError] = useState<string | null>(null);
  const [discovering, setDiscovering] = useState(true);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState(0);
  const cooldown = useRef(0);
  const session = useRef(new AbortController());
  const posting = useRef(false),
    reading = useRef(false),
    pagingRef = useRef(false),
    generation = useRef(0);
  const checks = useRef(new Map<string, Promise<PointPurchase | null>>());
  const readSequence = useRef(0);
  const readVersions = useRef(new Map<string, number>());
  const syncing = useRef<Promise<boolean> | null>(null);
  const readSlots = useRef<{ active: number; waiting: (() => void)[] }>({ active: 0, waiting: [] });
  const refreshQueued = useRef(false);
  const reservedWindow = useRef<ReturnType<typeof reserveCheckoutWindow> | null>(null);
  const rotation = useRef(0);
  const update = useCallback((key: string, change: Partial<PointOperation>) => {
    rows.current = rows.current.map((row) =>
      row.intent.key === key ? { ...row, ...change } : row,
    );
    setOperations(rows.current);
  }, []);
  const refresh = useCallback(async function refreshSnapshot() {
    if (reading.current) {
      refreshQueued.current = true;
      return;
    }
    reading.current = true;
    const signal = session.current.signal,
      version = ++generation.current;
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        pointsApi.packages(signal),
        pointsApi.wallet(signal),
        pointsApi.movements(null, signal),
      ]);
      if (signal.aborted || version !== generation.current) return;
      const [packs, balance, history] = results;
      if (packs.status === 'fulfilled') setPackages(packs.value);
      if (balance.status === 'fulfilled') setWallet(balance.value);
      if (history.status === 'fulfilled') {
        setMovements(history.value.data);
        setCursor(history.value.nextCursor);
      }
      setReadErrors(
        results.flatMap((r, i) =>
          r.status === 'rejected'
            ? [
                [
                  'No pudimos actualizar los paquetes.',
                  'No pudimos actualizar el saldo.',
                  'No pudimos actualizar los movimientos.',
                ][i],
              ]
            : [],
        ),
      );
    } finally {
      if (version === generation.current) reading.current = false;
      if (!signal.aborted) setLoading(false);
      if (!signal.aborted && refreshQueued.current) {
        refreshQueued.current = false;
        void refreshSnapshot();
      }
    }
  }, []);
  const failure = useCallback(
    (caught: unknown, key?: string) => {
      const message =
        caught instanceof CheckoutWindowError ? caught.message : pointErrorMessage(caught);
      const wait =
        caught instanceof ApiError && [429, 503].includes(caught.status)
          ? Date.now() + Math.min(86400, Math.max(1, caught.retryAfterSeconds ?? 5)) * 1000
          : 0;
      if (wait) {
        cooldown.current = Math.max(cooldown.current, wait);
        setRetryAt(cooldown.current);
      }
      if (key) update(key, { error: message, ...(wait ? { retryAt: wait } : {}) });
      else setError(message);
    },
    [update],
  );
  const mergeStored = useCallback(() => {
    const stored = readPointIntents(actor);
    const next: PointOperation[] = stored.map((intent) => {
      const known = rows.current.find((row) => row.intent.key === intent.key);
      if (
        known &&
        (known.intent.packageId !== intent.packageId ||
          (known.intent.purchaseId &&
            intent.purchaseId &&
            known.intent.purchaseId !== intent.purchaseId))
      )
        throw new Error('Intención inconsistente');
      return known
        ? {
            ...known,
            intent: known.intent.purchaseId
              ? { ...intent, purchaseId: known.intent.purchaseId }
              : intent,
          }
        : { intent, noticeStartedAt: pointNoticeStartedAt(actor, intent.key) };
    });
    // Never drop an in-flight/local operation because another tab changed storage.
    for (const row of rows.current)
      if (!next.some((r) => r.intent.key === row.intent.key)) next.push(row);
    const order = new Map(rows.current.map((row, index) => [row.intent.key, index]));
    next.sort(
      (a, b) =>
        (order.get(a.intent.key) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.intent.key) ?? Number.MAX_SAFE_INTEGER),
    );
    rows.current = next;
    setOperations(next);
    return next;
  }, [actor]);
  const accept = useCallback(
    (result: PointPurchase, key: string) => {
      const row = rows.current.find((r) => r.intent.key === key);
      if (
        !row ||
        result.packageId !== row.intent.packageId ||
        (row.intent.purchaseId && result.id !== row.intent.purchaseId)
      )
        throw new Error('Compra inválida');
      if (row.purchase && credited(row.purchase) && !credited(result)) return row.purchase;
      const intent = { ...row.intent, purchaseId: result.id };
      saveIndependentPointIntent(actor, intent);
      const successNotice = observePointNotice(actor, key, result);
      update(key, { intent, purchase: result, successNotice, error: undefined });
      readVersions.current.set(key, ++readSequence.current);
      return result;
    },
    [actor, update],
  );
  const check = useCallback(
    (key: string): Promise<PointPurchase | null> => {
      const inflight = checks.current.get(key);
      if (inflight) return inflight;
      const row = rows.current.find((r) => r.intent.key === key);
      if (
        !row?.intent.purchaseId ||
        row.creating ||
        (row.retryAt ?? 0) > Date.now() ||
        cooldown.current > Date.now()
      )
        return Promise.resolve(null);
      const signal = session.current.signal;
      update(key, { checking: true });
      const work = (async () => {
        await new Promise<void>((resolve) => {
          if (readSlots.current.active < 2) {
            readSlots.current.active++;
            resolve();
          } else readSlots.current.waiting.push(resolve);
        });
        try {
          if (signal.aborted) return null;
          const result = await pointsApi.purchase(row.intent.purchaseId!, signal);
          if (signal.aborted) return null;
          return accept(result, key);
        } catch (caught) {
          if (!signal.aborted) failure(caught, key);
          return null;
        } finally {
          const next = readSlots.current.waiting.shift();
          if (next) next();
          else readSlots.current.active--;
          if (!signal.aborted) {
            readVersions.current.set(key, ++readSequence.current);
            checks.current.delete(key);
            update(key, { checking: false });
          }
        }
      })();
      checks.current.set(key, work);
      return work;
    },
    [accept, failure, update],
  );
  // Discover purchases across devices in batches, then recover any local IDs not listed.
  // Uncertain intentions without an ID are never POSTed automatically.
  const checkAll = useCallback(() => {
    if (syncing.current) return syncing.current;
    setDiscovering(true);
    const signal = session.current.signal;
    const work = (async () => {
      let newlyConfirmed = false;
      const started = readSequence.current;
      try {
        mergeStored();
      } catch {
        if (!signal.aborted)
          setStorageError(
            'No pudimos recuperar las compras guardadas. No borres los datos si tenés pagos pendientes.',
          );
      }
      try {
        if (cooldown.current > Date.now()) return false;
        let cursor: string | null = null;
        const cursors = new Set<string>();
        do {
          const page = await pointsApi.purchases(cursor, signal);
          if (signal.aborted) return false;
          for (const purchase of page.data) {
            const known = rows.current.find(
              (r) =>
                r.intent.key === purchase.idempotencyKey || r.intent.purchaseId === purchase.id,
            );
            if (
              known &&
              (known.intent.key !== purchase.idempotencyKey ||
                known.intent.packageId !== purchase.packageId ||
                (known.intent.purchaseId && known.intent.purchaseId !== purchase.id))
            )
              throw new Error('Compra inconsistente');
            // A newer detail/POST result wins over this older list snapshot.
            if (
              known?.creating ||
              known?.checking ||
              (readVersions.current.get(purchase.idempotencyKey) ?? 0) > started
            )
              continue;
            if (!known) {
              const intent = {
                key: purchase.idempotencyKey,
                packageId: purchase.packageId,
                purchaseId: purchase.id,
              };
              saveIndependentPointIntent(actor, intent);
              rows.current = [...rows.current, { intent }];
              setOperations(rows.current);
            }
            const wasCredited = known && creditedIfKnown(known);
            const accepted = accept(purchase, purchase.idempotencyKey);
            if (!wasCredited && credited(accepted)) newlyConfirmed = true;
          }
          cursor = page.nextCursor;
          if (cursor && cursors.has(cursor)) throw new Error('Cursor de compras repetido');
          if (cursor) cursors.add(cursor);
        } while (cursor && !signal.aborted);
        if (!signal.aborted) setPurchasesError(null);
      } catch (caught) {
        if (!signal.aborted) {
          setPurchasesError(
            'No pudimos recuperar todas tus compras. Conservamos los intentos guardados; podés volver a actualizar.',
          );
          if (caught instanceof ApiError && [401, 403, 429, 503].includes(caught.status))
            failure(caught);
        }
      }
      try {
        const visited = new Set<string>();
        for (;;) {
          if (signal.aborted) return false;
          const row = rows.current.find(
            (r) =>
              r.intent.purchaseId &&
              !visited.has(r.intent.key) &&
              !creditedIfKnown(r) &&
              (readVersions.current.get(r.intent.key) ?? 0) <= started,
          );
          if (!row) break;
          visited.add(row.intent.key);
          const result = await check(row.intent.key);
          if (result && credited(result)) newlyConfirmed = true;
        }
      } catch {
        if (!signal.aborted)
          setStorageError(
            'No pudimos recuperar las compras guardadas. No borres los datos si tenés pagos pendientes.',
          );
      }
      if (newlyConfirmed && !signal.aborted) await refresh();
      return newlyConfirmed;
    })();
    syncing.current = work;
    void work.finally(() => {
      if (!signal.aborted) {
        syncing.current = null;
        setDiscovering(false);
      }
    });
    return work;
  }, [accept, actor, check, failure, mergeStored, refresh]);
  const checkNext = useCallback(async () => {
    const pending = rows.current.filter((r) => r.intent.purchaseId && !creditedIfKnown(r));
    if (!pending.length) return null;
    return check(pending[rotation.current++ % pending.length].intent.key);
  }, [check]);
  const runCheckout = async (packageId: string, existingKey?: string) => {
    if (
      storageError ||
      posting.current ||
      cooldown.current > Date.now() ||
      session.current.signal.aborted
    )
      return;
    const previous = existingKey ? rows.current.find((r) => r.intent.key === existingKey) : null;
    if (
      existingKey &&
      (!previous || previous.checking || previous.creating || !recoverablePointOperation(previous))
    )
      return;
    posting.current = true;
    let popup: ReturnType<typeof reserveCheckoutWindow> | undefined;
    let key: string | undefined;
    const signal = session.current.signal;
    try {
      popup = reserveCheckoutWindow(navigateTo);
      reservedWindow.current = popup;
      const intent = previous?.intent ?? { packageId, key: 'points-' + crypto.randomUUID() };
      key = intent.key;
      saveIndependentPointIntent(actor, intent); // Durable BEFORE dispatch, including timeouts.
      registerPointNoticeIntent(actor, key);
      if (!previous) {
        rows.current = [
          ...rows.current,
          { intent, noticeStartedAt: pointNoticeStartedAt(actor, key) },
        ];
        setOperations(rows.current);
      }
      update(key, { creating: true, error: undefined });
      setCreatingKey(key);
      setError(null);
      const send = () => {
        if (signal.aborted) throw new Error('Sesión finalizada');
        return pointsApi.start(packageId, intent.key, signal);
      };
      const result = navigator.locks
        ? await navigator.locks.request('discordia.points:' + actor + ':' + key, send)
        : await send();
      if (signal.aborted) return;
      accept(result, key);
      if (payable(result)) popup.navigate(result.checkout!.checkoutUrl!);
      if (credited(result)) void refresh();
    } catch (caught) {
      if (!signal.aborted)
        failure(caught, key && rows.current.some((r) => r.intent.key === key) ? key : undefined);
    } finally {
      popup?.close();
      if (reservedWindow.current === popup) reservedWindow.current = null;
      if (!signal.aborted) {
        posting.current = false;
        setCreatingKey(null);
        if (key) update(key, { creating: false });
      }
    }
  };
  const continuePayment = (key: string) => {
    const row = rows.current.find((r) => r.intent.key === key);
    if (
      !row ||
      row.checking ||
      row.creating ||
      posting.current ||
      cooldown.current > Date.now() ||
      session.current.signal.aborted
    )
      return;
    let popup: ReturnType<typeof reserveCheckoutWindow> | undefined;
    try {
      const saved = readPointIntents(actor).find((i) => i.key === key);
      if (
        !saved ||
        saved.purchaseId !== row.purchase?.id ||
        saved.packageId !== row.intent.packageId ||
        !payable(row.purchase)
      ) {
        update(key, { error: 'Consultá el estado de tu compra antes de continuar el pago.' });
        return;
      }
      popup = reserveCheckoutWindow(navigateTo);
      popup.navigate(row.purchase!.checkout!.checkoutUrl!);
      update(key, { error: undefined });
    } catch (caught) {
      failure(caught, key);
    } finally {
      popup?.close();
    }
  };
  const more = async () => {
    if (!cursor || pagingRef.current || reading.current) return;
    pagingRef.current = true;
    setPaging(true);
    const signal = session.current.signal,
      version = generation.current;
    try {
      const next = await pointsApi.movements(cursor, signal);
      if (signal.aborted || version !== generation.current) return;
      setMovements((old) => [...old, ...next.data.filter((m) => !old.some((r) => r.id === m.id))]);
      setCursor(next.nextCursor);
    } catch {
      if (!signal.aborted) setError('No pudimos cargar más movimientos. Podés volver a intentar.');
    } finally {
      pagingRef.current = false;
      if (!signal.aborted) setPaging(false);
    }
  };
  const callbacks = useRef({ checkAll, refresh });
  callbacks.current = { checkAll, refresh };
  useEffect(() => {
    if (session.current.signal.aborted) {
      session.current = new AbortController();
      checks.current.clear();
      syncing.current = null;
      posting.current = false;
      reading.current = false;
    }
    void callbacks.current.refresh();
    void callbacks.current.checkAll();
    const stopResume = onAppResume(async () => {
      const confirmed = await callbacks.current.checkAll();
      if (!confirmed && !session.current.signal.aborted) await callbacks.current.refresh();
    });
    const storage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === 'discordia.points.intent.v1:' + actor ||
        event.key.startsWith(pointIntentPrefix(actor))
      ) {
        try {
          mergeStored();
        } catch {
          setStorageError('No pudimos recuperar las compras guardadas.');
        }
        void callbacks.current.checkAll();
      }
    };
    window.addEventListener('storage', storage);
    return () => {
      session.current.abort();
      reservedWindow.current?.close();
      stopResume();
      window.removeEventListener('storage', storage);
    };
  }, [actor, mergeStored]);
  return {
    operations,
    storageError,
    packages,
    wallet,
    movements,
    cursor,
    readErrors,
    purchasesError,
    discovering,
    loading,
    paging,
    error,
    retryAt,
    creatingKey,
    refresh,
    more,
    check,
    checkAll,
    checkNext,
    buy: (packageId: string) => runCheckout(packageId),
    retry: (key: string) => {
      const row = rows.current.find((r) => r.intent.key === key);
      if (row) return runCheckout(row.intent.packageId, key);
    },
    continuePayment,
  };
}
