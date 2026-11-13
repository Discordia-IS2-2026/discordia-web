import { ApiError } from '../api/client';

/** CA3: mensaje cuando Google no responde; siempre ofrece email y contraseña. */
export const GOOGLE_UNAVAILABLE_MESSAGE =
  'No pudimos conectar con Google. Podés ingresar con tu email y contraseña.';

/** El backend respondió algo que este cliente no sabe manejar. */
export const GOOGLE_LOGIN_FAILED_MESSAGE =
  'No pudimos iniciar sesión con Google. Intentá de nuevo en unos minutos.';

/** El backend responde 503 cuando no puede validar el token contra Google. */
export function isIdentityProviderUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503;
}

/** Mensaje para cualquier error de `authApi.google` / `authApi.googleComplete`. */
export function googleAuthErrorMessage(error: unknown): string {
  if (isIdentityProviderUnavailable(error)) {
    return GOOGLE_UNAVAILABLE_MESSAGE;
  }
  if (error instanceof ApiError && error.status === 429) {
    return 'Demasiados intentos. Esperá unos minutos antes de volver a intentar.';
  }
  if (error instanceof ApiError) {
    return error.message;
  }
  return GOOGLE_UNAVAILABLE_MESSAGE;
}
