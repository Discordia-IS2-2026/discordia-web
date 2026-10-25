import { ApiError } from '@discordia/core';

export const BANNED_FROM_SERVER_TITLE = 'No puedes unirte';
export const BANNED_FROM_SERVER_MESSAGE = 'No puedes unirte a este servidor porque estás vetado.';

/** detail del 403 de discordia-servers cuando el objetivo tiene un rol igual o superior. */
export const BAN_TARGET_ROLE_TOO_HIGH_DETAIL = 'target has an equal or higher role';
export const BAN_TARGET_ROLE_TOO_HIGH_MESSAGE =
  'No puedes vetar a alguien con un rol igual o superior al tuyo.';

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
    // Va antes que la tabla: el 403 genérico ("sin permiso") no aplica a quien sí modera.
    if (error.status === 403 && error.body?.detail === BAN_TARGET_ROLE_TOO_HIGH_DETAIL) {
      return BAN_TARGET_ROLE_TOO_HIGH_MESSAGE;
    }
    return byStatus[error.status] ?? genericByStatus[error.status] ?? fallback;
  }

  return fallback;
}
