import { ApiError } from './client';

/** detail con el que discordia-servers rechaza toda operación sobre un servidor suspendido. */
export const SERVER_SUSPENDED_DETAIL = 'server is suspended';

export function isServerSuspendedError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    error.body?.detail === SERVER_SUSPENDED_DETAIL
  );
}

// Only display messages written for users, never raw API or JavaScript errors.
export function getUserErrorMessage(error: unknown, fallback: string): string {
  if (isServerSuspendedError(error)) {
    return 'Este servidor está suspendido por el staff de Discordia.';
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.';
      case 403:
        return 'No tienes permiso para hacer esto.';
      case 429:
        return 'Espera un momento antes de volver a intentarlo.';
    }
  }

  return fallback;
}
