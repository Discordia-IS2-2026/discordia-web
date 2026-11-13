import type {
  PremiumBenefits,
  PremiumPlan,
  PremiumSubscription,
  PremiumSubscriptionStatus,
} from '../../services/types';

/**
 * - active: billing confirmó un cobro que cubre hoy.
 * - pending: hay un contrato abierto sin cobertura (checkout sin terminar, pago
 *   en efectivo, webhook en camino o renovación demorada). Billing no deja abrir otro.
 * - failed: el último intento fue rechazado. Se puede reintentar.
 * - inactive: nunca contrató, venció o canceló.
 */
export type PremiumPhase = 'inactive' | 'pending' | 'active' | 'failed';

export interface PremiumSnapshot {
  phase: PremiumPhase;
  /** Plan contratado, si se conoce. */
  plan: PremiumPlan | null;
  /** Fin de la cobertura actual (solo en active). */
  validUntil: string | null;
  subscription: PremiumSubscription | null;
}

export const INACTIVE_SNAPSHOT: PremiumSnapshot = {
  phase: 'inactive',
  plan: null,
  validUntil: null,
  subscription: null,
};

/** Los mismos estados del índice parcial de billing que bloquean otro checkout. */
const OPEN_STATUSES: ReadonlySet<PremiumSubscriptionStatus> = new Set([
  'CREATING',
  'PENDING',
  'RECONCILIATION_REQUIRED',
  'ACTIVE',
  'PAUSED',
]);

/**
 * Estado premium a partir de lo que dice billing. Nunca se usan los parámetros
 * de la URL de retorno de Mercado Pago: se pueden falsificar. `benefits` manda:
 * `subscription.status = ACTIVE` solo registra que hubo un cobro, no que cubra hoy.
 */
export function derivePremium(
  benefits: PremiumBenefits,
  subscription: PremiumSubscription | null,
  plans: PremiumPlan[],
): PremiumSnapshot {
  // HTTP types alone cannot validate an unexpected provider/Gateway response.
  if (
    !benefits ||
    typeof benefits.active !== 'boolean' ||
    (benefits.validUntil !== null &&
      (typeof benefits.validUntil !== 'string' ||
        !Number.isFinite(Date.parse(benefits.validUntil)))) ||
    (benefits.active && benefits.validUntil === null)
  ) {
    throw new Error('Respuesta de beneficios Premium inválida');
  }
  const plan = plans.find((item) => item.id === subscription?.planId) ?? null;
  if (benefits.active)
    return { phase: 'active', plan, validUntil: benefits.validUntil, subscription };
  if (subscription && OPEN_STATUSES.has(subscription.status))
    return { phase: 'pending', plan, validUntil: null, subscription };
  if (subscription?.status === 'FAILED')
    return { phase: 'failed', plan, validUntil: null, subscription };
  return { ...INACTIVE_SNAPSHOT, subscription };
}

/** Ya no va a cambiar solo: no hace falta seguir consultando. */
export const isSettled = (snapshot: PremiumSnapshot) =>
  snapshot.phase === 'active' || snapshot.phase === 'failed' || snapshot.phase === 'inactive';

/** Espera entre consultas: el webhook de MP suele tardar unos segundos. ~20 s en total. */
export const POLL_DELAYS_MS = [0, 1500, 2500, 4000, 5000, 7000];

const abortError = () => new DOMException('Polling cancelado', 'AbortError');

export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(abortError());
      },
      { once: true },
    );
  });
}

interface PollOptions {
  delaysMs?: number[];
  signal?: AbortSignal;
  /** Para los tests. */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Se llama con cada lectura (para mostrar el intento). */
  onAttempt?: (attempt: number, snapshot: PremiumSnapshot | null) => void;
}

/**
 * Consulta a billing hasta que el estado se resuelva (activo, rechazado o sin
 * intento) o se acaben los reintentos. Devuelve la última lectura: si sigue
 * pending, la pantalla de retorno muestra "Tu pago está siendo procesado".
 * Un error de red no corta el polling; solo se propaga si fallaron todas.
 */
export async function pollPremium(
  load: (signal?: AbortSignal) => Promise<PremiumSnapshot>,
  { delaysMs = POLL_DELAYS_MS, signal, wait = sleep, onAttempt }: PollOptions = {},
): Promise<PremiumSnapshot> {
  let last: PremiumSnapshot | null = null;
  let lastError: unknown = null;
  for (const [index, ms] of delaysMs.entries()) {
    if (ms > 0) await wait(ms, signal);
    try {
      last = await load(signal);
      lastError = null;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
    onAttempt?.(index + 1, last);
    if (last && lastError === null && isSettled(last)) return last;
  }
  if (last) return last;
  throw lastError;
}
