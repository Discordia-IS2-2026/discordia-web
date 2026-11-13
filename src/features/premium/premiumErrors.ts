import { ApiError } from '@discordia/core';

/** Código de Problem Details de billing (body.code), si vino. */
export function billingCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const code = error.body?.code;
  return typeof code === 'string' ? code : null;
}

/**
 * Rechazos definitivos: reintentar con la misma Idempotency-Key solo repetiría
 * la respuesta guardada, así que el próximo intento usa una clave nueva. Ante
 * timeouts o 503 se reusa la clave: si el primer intento llegó, es un replay.
 */
export function needsNewIdempotencyKey(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const code = billingCode(error);
  if (code === 'PROVIDER_REQUEST_REJECTED' || code === 'IDEMPOTENCY_KEY_REUSED') return true;
  return error.status >= 400 && error.status < 500 && error.status !== 409 && error.status !== 429;
}

export function checkoutErrorMessage(error: unknown): string {
  switch (billingCode(error)) {
    case 'PROVIDER_REQUEST_REJECTED':
      return 'Mercado Pago no pudo procesar la operación. No se realizó ningún cargo.';
    case 'PAYMENT_PROVIDER_UNAVAILABLE':
      return 'Mercado Pago no está disponible en este momento. Probá de nuevo en unos minutos.';
    case 'PLAN_NOT_FOUND':
      return 'Ese plan ya no está disponible. Elegí otro.';
    case 'SUBSCRIPTION_CONFIRMATION_PENDING':
      return 'Estamos confirmando tu suscripción con Mercado Pago. Probá de nuevo en unos segundos.';
  }
  if (error instanceof ApiError && error.status === 429)
    return 'Demasiados intentos seguidos. Esperá un momento y volvé a probar.';
  if (error instanceof ApiError && error.status >= 500)
    return 'No pudimos confirmar el resultado. Consultá el estado antes de iniciar otro pago; podés reintentar esta misma solicitud.';
  return 'No pudimos iniciar el pago. Revisá tu conexión y volvé a intentar.';
}

/**
 * Defensa extra: solo se redirige a HTTPS (el init_point de MP) o al mismo
 * origen (mock). Billing ya valida que sea el checkout de MP Argentina.
 */
export function isSafeCheckoutUrl(url: string, origin = window.location.origin): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.origin === origin;
  } catch {
    return false;
  }
}
