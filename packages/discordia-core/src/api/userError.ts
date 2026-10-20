import { ApiError } from './client';

// Only display messages written for users, never raw API or JavaScript errors.
export function getUserErrorMessage(error: unknown, fallback: string): string {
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
