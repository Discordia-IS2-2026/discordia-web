import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import { memberTimedOutMessage } from '../servers/memberTimeout';

/**
 * Qué decirle a quien tocó un botón de un mensaje (p. ej. ⏭️ del reproductor) si
 * messaging lo rechazó. Compartido por web y mobile.
 */
export const pressComponentErrorMessage = (error: unknown): string => {
  const timedOut = memberTimedOutMessage(error);
  if (timedOut) return timedOut;
  if (error instanceof ApiError && error.status === 404) return 'Este botón ya no está activo.';
  return getUserErrorMessage(error, 'No se pudo usar el botón. Probá de nuevo.');
};
