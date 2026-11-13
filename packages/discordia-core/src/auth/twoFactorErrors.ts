import { ApiError } from '../api/client';

export type TwoFactorLoginError =
  /** 400: el código no es válido o venció. */
  | { kind: 'invalid-code' }
  /** 401: el mfa_token venció o ya se usó; hay que volver a poner la contraseña. */
  | { kind: 'mfa-token-invalid' }
  /** 429: demasiados intentos. */
  | { kind: 'too-many-attempts'; retryAfterSeconds: number | null }
  /** 403: cuenta suspendida; `message` es el del backend, como en el login. */
  | { kind: 'account-suspended'; message: string }
  /** 503, error de red o cualquier otra cosa: se puede reintentar. */
  | { kind: 'unavailable' };

/** Clasifica un error de POST /auth/login/2fa para que cada app muestre su mensaje. */
export function classifyTwoFactorLoginError(error: unknown): TwoFactorLoginError {
  if (!(error instanceof ApiError)) {
    return { kind: 'unavailable' };
  }
  switch (error.status) {
    case 400:
      return { kind: 'invalid-code' };
    case 401:
      return { kind: 'mfa-token-invalid' };
    case 403:
      return { kind: 'account-suspended', message: error.message };
    case 429:
      return { kind: 'too-many-attempts', retryAfterSeconds: error.retryAfterSeconds };
    default:
      return { kind: 'unavailable' };
  }
}

/** Formato de un código de recuperación: 16 caracteres, con o sin guiones. */
export function looksLikeRecoveryCode(code: string): boolean {
  return /^[A-Za-z0-9]{16}$/.test(code.replace(/[-\s]/g, ''));
}
