import { ApiError } from '@discordia/core';

export const INVALID_MFA_CODE_MESSAGE =
  'Código incorrecto o vencido. Probá con el código actual de tu app.';

export const MFA_TOKEN_INVALID_MESSAGE =
  'La verificación ya no es válida. Ingresá tu email y contraseña de nuevo.';

export function retryAfterMessage(retryAfterSeconds: number | null): string {
  if (!retryAfterSeconds || retryAfterSeconds <= 0) {
    return 'Demasiados intentos. Probá de nuevo en unos minutos.';
  }
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Demasiados intentos. Probá de nuevo en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`;
}

export interface TwoFactorFailure {
  message: string;
  /** 503, red o un error inesperado: la misma acción puede salir bien si se reintenta. */
  canRetry: boolean;
  problemType: string | null;
}

/** Errores de la gestión del 2FA (setup, confirm, recovery-codes, disable). Ninguno cierra la sesión. */
export function describeTwoFactorError(error: unknown): TwoFactorFailure {
  if (!(error instanceof ApiError)) {
    return {
      message: 'No pudimos conectarnos. Revisá tu conexión e intentá de nuevo.',
      canRetry: true,
      problemType: null,
    };
  }
  const problemType = error.problemType;
  switch (error.status) {
    case 400:
      if (problemType === 'invalid-mfa-code') {
        return { message: INVALID_MFA_CODE_MESSAGE, canRetry: false, problemType };
      }
      break;
    case 401:
      return {
        message: 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.',
        canRetry: false,
        problemType,
      };
    case 403:
      return {
        message: problemType === 'invalid-password' ? 'Contraseña incorrecta.' : error.message,
        canRetry: false,
        problemType,
      };
    case 409:
      return { message: error.message, canRetry: false, problemType };
    case 429:
      return { message: retryAfterMessage(error.retryAfterSeconds), canRetry: false, problemType };
  }
  return {
    message: 'No pudimos completar la acción en este momento. Intentá de nuevo.',
    canRetry: error.status >= 500,
    problemType,
  };
}
