import { ApiError } from './client';

// Only display messages written for users, never raw API or JavaScript errors.
export function getUserErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return 'Tu sesión expiró. Volvé a iniciar sesión para continuar.';
      case 403:
        return 'No tenés permiso para hacer esto.';
      case 429:
        return 'Esperá un momento antes de volver a intentarlo.';
    }
  }

  return fallback;
}
