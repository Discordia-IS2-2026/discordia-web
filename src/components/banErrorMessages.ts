import { ApiError } from '@discordia/core';

export const BANNED_FROM_SERVER_TITLE = 'No puedes unirte';
export const BANNED_FROM_SERVER_MESSAGE = 'No puedes unirte a este servidor porque estás vetado.';

const genericByStatus: Record<number, string> = {
  401: 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.',
  403: 'No tienes permiso para moderar este servidor.',
  429: 'Espera un momento antes de volver a intentarlo.',
};

// Igual que getUserErrorMessage de core, pero en español y con mensajes propios por status.
export function getBanErrorMessage(
  error: unknown,
  fallback: string,
  byStatus: Partial<Record<number, string>> = {},
): string {
  if (error instanceof ApiError) {
    return byStatus[error.status] ?? genericByStatus[error.status] ?? fallback;
  }

  return fallback;
}
