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
  canStartAnother,
  clearPointIntent,
  credited,
  pointErrorMessage,
  readPointIntent,
  savePointIntent,
} from './pointStoreState';
import type { PointIntent } from './pointStoreState';

export function usePointStore(actor: string, navigateTo: (url: string) => void) {
  const initial = useRef<{ intent: PointIntent | null; error: string | null } | null>(null);
  if (!initial.current) {
    try {
      initial.current = { intent: readPointIntent(actor), error: null };
    } catch {
      initial.current = {
        intent: null,
        error:
          'No pudimos recuperar el intento guardado. Habilitá el almacenamiento local antes de comprar; no borres los datos si tenés un pago pendiente.',
      };
    }
  }
  const [intent, setIntent] = useState(initial.current.intent);
  const intentRef = useRef(intent);
  const [storageError] = useState(initial.current.error);
  const [packages, setPackages] = useState<PointPackage[]>([]);
  const [wallet, setWallet] = useState<PointWallet | null>(null);
  const [movements, setMovements] = useState<PointMovement[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [purchase, setPurchase] = useState<PointPurchase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readErrors, setReadErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [paging, setPaging] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [expiredAttempt, setExpiredAttempt] = useState(false);
  const session = useRef(new AbortController());
  const action = useRef(false),
    reading = useRef(false),
    pagingRef = useRef(false),
    generation = useRef(0);
  const checking = useRef<Promise<PointPurchase | null> | null>(null);
  const refreshQueued = useRef(false);
  const refresh = useCallback(async function refreshSnapshot() {
    if (reading.current) {
      refreshQueued.current = true;
      return;
    }
    reading.current = true;
    const signal = session.current.signal;
    const version = ++generation.current;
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
  const store = useCallback(
    (value: PointIntent) => {
      savePointIntent(actor, value);
      intentRef.current = value;
      setIntent(value);
    },
    [actor],
  );
  const failure = useCallback((caught: unknown) => {
    setError(pointErrorMessage(caught));
    if (caught instanceof ApiError && [429, 503].includes(caught.status))
      setRetryAt(Date.now() + Math.min(86400, Math.max(1, caught.retryAfterSeconds ?? 5)) * 1000);
    if (
      caught instanceof ApiError &&
      ['POINT_PURCHASE_EXPIRED', 'POINT_PACKAGE_NOT_FOUND'].includes(String(caught.body?.code))
    )
      setExpiredAttempt(true);
  }, []);
  const accept = useCallback(
    (result: PointPurchase, key: string) => {
      const current = intentRef.current;
      const latest = readPointIntent(actor);
      if (!current || latest?.key !== key || current.key !== key) {
        intentRef.current = latest;
        setIntent(latest);
        setPurchase(null);
        setError('La compra cambió en otra pestaña. Consultá su estado antes de continuar.');
        return false;
      }
      store({ ...current, purchaseId: result.id });
      setPurchase(result);
      setExpiredAttempt(false);
      setError(null);
      if (credited(result)) void refresh();
      return true;
    },
    [actor, refresh, store],
  );
  const check = useCallback(() => {
    if (checking.current) return checking.current;
    const current = intentRef.current;
    if (!current?.purchaseId || action.current) return Promise.resolve(null);
    const purchaseId = current.purchaseId;
    action.current = true;
    setBusy(true);
    const signal = session.current.signal;
    const work = (async () => {
      try {
        const result = await pointsApi.purchase(purchaseId, signal);
        if (signal.aborted) return null;
        return accept(result, current.key) ? result : null;
      } catch (caught) {
        if (!signal.aborted) failure(caught);
        return null;
      } finally {
        if (!signal.aborted) {
          checking.current = null;
          action.current = false;
          setBusy(false);
        }
      }
    })();
    checking.current = work;
    return work;
  }, [accept, failure]);
  const buy = useCallback(
    async (packageId: string) => {
      if (storageError || action.current || retryAt > Date.now()) return;
      const previous = intentRef.current;
      const completed = Boolean(
        previous && purchase && purchase.id === previous.purchaseId && canStartAnother(purchase),
      );
      if (previous && previous.packageId !== packageId && !completed) return;
      action.current = true;
      setBusy(true);
      setError(null);
      const signal = session.current.signal;
      try {
        let usedKey = '';
        // Persist BEFORE the POST. Ambiguous errors and reloads must reuse this key.
        const start = async () => {
          if (signal.aborted) throw new Error('Sesión finalizada');
          let current = readPointIntent(actor) ??
            previous ?? { packageId, key: `points-${crypto.randomUUID()}` };
          // Only a known terminal result can release its key. Recheck it inside
          // the cross-tab lock so an intervening purchase is never discarded.
          if (completed && current.key === previous?.key && current.purchaseId === purchase?.id)
            current = { packageId, key: `points-${crypto.randomUUID()}` };
          if (current.packageId !== packageId) throw new Error('Ya existe otra compra pendiente');
          store(current);
          if (current.key !== previous?.key) setPurchase(null);
          usedKey = current.key;
          return pointsApi.start(packageId, current.key, signal);
        };
        const result = navigator.locks
          ? await navigator.locks.request(`discordia.points:${actor}`, start)
          : await start();
        if (signal.aborted) return;
        if (!accept(result, usedKey)) return;
        const url = result.checkout?.checkoutUrl;
        if (
          url &&
          !result.reviewRequired &&
          result.status === 'PENDING_PAYMENT' &&
          result.checkout?.status === 'READY' &&
          Date.parse(result.expiresAt) > Date.now() &&
          isPointCheckoutUrl(url)
        )
          navigateTo(url);
      } catch (caught) {
        if (!signal.aborted) failure(caught);
      } finally {
        if (!signal.aborted) {
          action.current = false;
          setBusy(false);
        }
      }
    },
    [accept, actor, failure, navigateTo, purchase, retryAt, storageError, store],
  );
  const newPurchase = () => {
    if (action.current || !(expiredAttempt || (purchase && canStartAnother(purchase)))) return;
    try {
      clearPointIntent(actor);
      intentRef.current = null;
      setIntent(null);
      setPurchase(null);
      setExpiredAttempt(false);
      setError(null);
    } catch {
      setError('No pudimos guardar el cambio. No se inició otra compra.');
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
      setMovements((rows) => [
        ...rows,
        ...next.data.filter((m) => !rows.some((r) => r.id === m.id)),
      ]);
      setCursor(next.nextCursor);
    } catch {
      if (!signal.aborted) setError('No pudimos cargar más movimientos. Podés volver a intentar.');
    } finally {
      pagingRef.current = false;
      if (!signal.aborted) setPaging(false);
    }
  };
  useEffect(() => {
    if (session.current.signal.aborted) {
      session.current = new AbortController();
      reading.current = false;
      action.current = false;
      checking.current = null;
    }
    void refresh();
    void check();
    const visible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
        void check();
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== `discordia.points.intent.v1:${actor}` || action.current) return;
      try {
        const next = readPointIntent(actor);
        intentRef.current = next;
        setIntent(next);
        setPurchase(null);
        void check();
      } catch {
        setError('No pudimos recuperar la compra de otra pestaña.');
      }
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    window.addEventListener('storage', storage);
    return () => {
      session.current.abort();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
      window.removeEventListener('storage', storage);
    };
  }, [actor, check, refresh]);
  return {
    packages,
    wallet,
    movements,
    cursor,
    purchase,
    intent,
    error: storageError ?? error,
    readErrors,
    loading,
    busy,
    paging,
    retryAt,
    expiredAttempt,
    buy,
    check,
    refresh,
    more,
    newPurchase,
  };
}
