import { createContext, useContext } from 'react';

import type {
  PremiumPlan,
  PremiumSubscription,
  PremiumCancellationResult,
} from '../../services/types';
import { INACTIVE_SNAPSHOT } from './premiumState';
import type { PremiumSnapshot } from './premiumState';

export interface PremiumContextValue extends PremiumSnapshot {
  /** loading: primera lectura en curso. error: billing no respondió. */
  status: 'loading' | 'ready' | 'error';
  /** Atajo para los beneficios: solo con cobertura confirmada por billing. */
  isPremium: boolean;
  plans: PremiumPlan[];
  /** Vuelve a leer beneficios y suscripción. */
  refresh(signal?: AbortSignal): Promise<PremiumSnapshot>;
  /** Refresca con reintentos hasta que el webhook se refleje (retorno de MP). */
  pollUntilSettled(signal?: AbortSignal): Promise<PremiumSnapshot>;
  startCheckout(planId: string, idempotencyKey: string): Promise<PremiumSubscription>;
  cancelRenewal(idempotencyKey: string): Promise<PremiumCancellationResult>;
  /** Abre el modal premium (Regalo, diamante, perfil, adjunto grande, emoji bloqueado). */
  openPremium(): void;
}

const outside: PremiumContextValue = {
  ...INACTIVE_SNAPSHOT,
  status: 'ready',
  isPremium: false,
  plans: [],
  refresh: async () => INACTIVE_SNAPSHOT,
  pollUntilSettled: async () => INACTIVE_SNAPSHOT,
  startCheckout: () => Promise.reject(new Error('Premium no disponible fuera del shell')),
  cancelRenewal: () => Promise.reject(new Error('Premium no disponible fuera del shell')),
  openPremium: () => {},
};

export const PremiumContext = createContext<PremiumContextValue | null>(null);

/**
 * Suscripción premium del usuario actual, desde cualquier componente. Sin
 * <PremiumProvider> (componentes sueltos en tests) se comporta como no premium.
 */
export function usePremium(): PremiumContextValue {
  return useContext(PremiumContext) ?? outside;
}
