import { ApiError } from '@discordia/core';
import { isPointUuid } from '../../services/api/points';
import type { PointPackage, PointPurchase } from '../../services/api/points';

export interface PointIntent {
  packageId: string;
  key: string;
  purchaseId?: string;
}
const storageKey = (actor: string) => `discordia.points.intent.v1:${actor}`;
export function readPointIntent(actor: string): PointIntent | null {
  const raw = localStorage.getItem(storageKey(actor));
  if (!raw) return null;
  const v: unknown = JSON.parse(raw);
  if (
    !v ||
    typeof v !== 'object' ||
    !('packageId' in v) ||
    !isPointUuid(v.packageId) ||
    !('key' in v) ||
    typeof v.key !== 'string' ||
    !/^[a-zA-Z0-9._:-]{1,128}$/.test(v.key) ||
    ('purchaseId' in v && !isPointUuid(v.purchaseId))
  )
    throw new Error('No se pudo recuperar el intento de compra');
  return v as PointIntent;
}
export function savePointIntent(actor: string, intent: PointIntent) {
  localStorage.setItem(storageKey(actor), JSON.stringify(intent));
}
export function clearPointIntent(actor: string) {
  localStorage.removeItem(storageKey(actor));
}
const pendingNoticeKey = (actor: string, purchaseId: string) =>
  `discordia.points.dismissed-pending.v1:${encodeURIComponent(actor)}:${purchaseId}`;
export function isPendingPointNoticeDismissed(actor: string, purchaseId: string): boolean {
  try {
    return localStorage.getItem(pendingNoticeKey(actor, purchaseId)) === '1';
  } catch {
    return false;
  }
}
/** Presentation only: never removes the intent or changes the purchase. */
export function dismissPendingPointNotice(actor: string, purchaseId: string) {
  if (!isPointUuid(purchaseId)) throw new Error('Compra inválida');
  localStorage.setItem(pendingNoticeKey(actor, purchaseId), '1');
}
export const credited = (p: PointPurchase) =>
  p.status === 'PAYMENT_CONFIRMED' && p.creditedAt !== null;
export const canStartAnother = (p: PointPurchase) =>
  !p.reviewRequired &&
  p.checkout?.status !== 'REVIEW_REQUIRED' &&
  (credited(p) ||
    ['EXPIRED', 'FAILED', 'CANCELED'].includes(p.status) ||
    p.checkout?.status === 'REJECTED');
export function pointPurchaseMessage(p: PointPurchase) {
  if (p.reviewRequired || p.checkout?.status === 'REVIEW_REQUIRED')
    return 'La compra requiere revisión. No vuelvas a pagar; conservamos tu operación.';
  if (credited(p)) return '¡Tus puntos fueron acreditados!';
  if (p.status === 'PAYMENT_CONFIRMED')
    return 'El pago está confirmado. Estamos esperando la acreditación de tus puntos.';
  if (p.status === 'EXPIRED' || p.checkout?.status === 'EXPIRED')
    return 'El enlace de pago venció. Si ya pagaste, consultá nuevamente: un pago tardío todavía puede confirmarse.';
  if (p.status === 'FAILED' || p.checkout?.status === 'REJECTED')
    return 'No se pudo completar la compra. Consultá el estado antes de iniciar otra.';
  if (p.status === 'CANCELED') return 'Esta compra está cancelada.';
  if (p.checkout?.status === 'UNCERTAIN')
    return 'Estamos verificando tu compra. No vuelvas a pagar mientras esperamos la confirmación.';
  if (!p.checkout || ['PREPARED', 'CREATING'].includes(p.checkout.status))
    return 'Estamos preparando tu enlace de pago. Tu compra sigue guardada.';
  return 'Tu compra está pendiente. Los puntos se acreditarán cuando se confirme el pago.';
}
export function pointErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 429)
    return 'Demasiados intentos. Esperá el tiempo indicado y reintentá la misma compra.';
  if (error instanceof ApiError && error.status === 503)
    return 'La tienda no está disponible temporalmente. Conservamos tu intento; no inicies otro pago.';
  if (error instanceof ApiError && error.status === 404)
    return 'No encontramos la compra o el paquete para esta cuenta. No inicies otro pago si ya pagaste.';
  return 'No pudimos confirmar el resultado. Revisá tu conexión y reintentá sin iniciar otro pago.';
}
export const pointNumber = (v: string) => new Intl.NumberFormat('es-AR').format(BigInt(v));
export function pointPrice(amount: string, currency: string) {
  const cents = BigInt(amount);
  return `${currency} ${pointNumber(String(cents / 100n))},${String(cents % 100n).padStart(2, '0')}`;
}

/** Catalog-only presentation; never changes the purchased commercial snapshot. */
export function pointPackageBonus(pack: PointPackage, base: PointPackage): string | null {
  if (pack.currency !== base.currency) return null;
  const denominator = BigInt(base.points) * BigInt(pack.amountMinor);
  if (denominator <= 0n || BigInt(base.amountMinor) <= 0n) return null;
  const extra = BigInt(pack.points) * BigInt(base.amountMinor) - denominator;
  const percent = (extra * 100n) / denominator;
  return percent > 0n ? String(percent) : null;
}
