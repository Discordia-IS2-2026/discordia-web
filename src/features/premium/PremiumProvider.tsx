import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useAuth } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import type { PremiumPlan } from '../../services/types';
import { UiContext } from '../../state/UiContext';
import { PremiumContext } from './PremiumContext';
import type { PremiumContextValue } from './PremiumContext';
import { derivePremium, INACTIVE_SNAPSHOT, pollPremium } from './premiumState';
import type { PremiumSnapshot } from './premiumState';

interface PremiumProviderProps {
  children: ReactNode;
  /** Para los tests del polling. */
  pollDelaysMs?: number[];
}

/**
 * Estado global de Premium. Se lee de billing al entrar y cada vez que se
 * vuelve a la pestaña (por si el pago se confirmó mientras tanto).
 */
export function PremiumProvider({ children, pollDelaysMs }: PremiumProviderProps) {
  const { user } = useAuth();
  // A new identity must never inherit another actor's coverage or late responses.
  return (
    <PremiumSessionProvider key={user?.id ?? 'anonymous'} pollDelaysMs={pollDelaysMs}>
      {children}
    </PremiumSessionProvider>
  );
}

function PremiumSessionProvider({ children, pollDelaysMs }: PremiumProviderProps) {
  const { premium } = useServices();
  const { user } = useAuth();
  const ui = useContext(UiContext);
  const dispatch = ui?.dispatch;
  const [snapshot, setSnapshot] = useState<PremiumSnapshot>(INACTIVE_SNAPSHOT);
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  const [status, setStatus] = useState<PremiumContextValue['status']>('loading');
  const plansRef = useRef<PremiumPlan[]>([]);
  const request = useRef(0);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!user) throw new Error('Sin sesión');
      const sequence = ++request.current;
      try {
        // Los planes casi no cambian: se piden una vez y se reusan.
        const plansPromise = plansRef.current.length
          ? Promise.resolve(plansRef.current)
          : premium.listPlans(signal);
        const [benefits, subscription, loadedPlans] = await Promise.all([
          premium.getBenefits(signal),
          premium.getSubscription(signal),
          plansPromise,
        ]);
        const next = derivePremium(benefits, subscription, loadedPlans);
        if (!signal?.aborted && sequence === request.current) {
          plansRef.current = loadedPlans;
          setPlans(loadedPlans);
          setSnapshot(next);
          setStatus('ready');
        }
        return next;
      } catch (error) {
        if (!signal?.aborted && sequence === request.current) setStatus('error');
        throw error;
      }
    },
    [premium, user],
  );

  const pollUntilSettled = useCallback(
    (signal?: AbortSignal) => pollPremium(refresh, { signal, delaysMs: pollDelaysMs }),
    [refresh, pollDelaysMs],
  );

  useEffect(() => {
    if (!user) return;
    let controller = new AbortController();
    refresh(controller.signal).catch(() => {});
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        controller.abort();
        controller = new AbortController();
        refresh(controller.signal).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, refresh]);

  // Expire confirmed coverage even if the tab remains open or Billing is offline.
  // Long periods need chained timers because browsers cap setTimeout at ~24 days.
  const [coverageExpired, setCoverageExpired] = useState(false);
  useEffect(() => {
    if (snapshot.phase !== 'active' || !snapshot.validUntil) return;
    let timer: ReturnType<typeof setTimeout>;
    const expiresAt = Date.parse(snapshot.validUntil);
    const check = () => {
      const remaining = expiresAt - Date.now();
      setCoverageExpired(remaining <= 0);
      if (remaining > 0) timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    check();
    return () => clearTimeout(timer);
  }, [snapshot]);

  const startCheckout = useCallback(
    (planId: string, idempotencyKey: string) => {
      if (!user) return Promise.reject(new Error('Sin sesión'));
      // Comprador de prueba de MP (dev o deploy con cuentas de prueba): MP rechaza un
      // pagador real con un vendedor de prueba. Definirla solo mientras billing use
      // cuentas de prueba. La identidad sigue saliendo del Gateway, no de este email.
      const testPayerEmail = import.meta.env.VITE_PREMIUM_TEST_PAYER_EMAIL?.trim();
      const payerEmail = testPayerEmail || user.email;
      return premium.startCheckout({ planId, payerEmail }, idempotencyKey);
    },
    [premium, user],
  );

  const cancelRenewal = useCallback(
    async (key: string) => {
      if (!user) throw new Error('Sin sesión');
      const result = await premium.cancelRenewal(key);
      await refresh().catch(() => {});
      return result;
    },
    [premium, user, refresh],
  );

  const openPremium = useCallback(() => {
    // Encima de lo que haya (p. ej. el perfil), para volver a él al cerrar.
    dispatch?.({ type: 'closeType', modal: 'premium' });
    dispatch?.({ type: 'push', modal: { type: 'premium' } });
  }, [dispatch]);

  const value = useMemo<PremiumContextValue>(
    () => ({
      ...snapshot,
      status,
      isPremium:
        status === 'ready' &&
        snapshot.phase === 'active' &&
        !coverageExpired &&
        snapshot.validUntil !== null &&
        Date.parse(snapshot.validUntil) > Date.now(),
      plans,
      refresh,
      pollUntilSettled,
      startCheckout,
      cancelRenewal,
      openPremium,
    }),
    [
      snapshot,
      status,
      coverageExpired,
      plans,
      refresh,
      pollUntilSettled,
      startCheckout,
      cancelRenewal,
      openPremium,
    ],
  );

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
}
