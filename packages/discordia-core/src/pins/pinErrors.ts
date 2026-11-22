import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import { memberTimedOutMessage } from '../servers/memberTimeout';
import { MAX_PINNED_MESSAGES } from '../types/message';

const errorCode = (error: ApiError): string | null => {
  const nested = error.body?.error;
  return typeof nested === 'object' &&
    nested !== null &&
    typeof (nested as { code?: unknown }).code === 'string'
    ? (nested as { code: string }).code
    : null;
};

/** Mensaje en castellano para un error al fijar, desfijar o listar los fijados. */
export const pinErrorMessage = (error: unknown, fallback: string): string => {
  const timedOut = memberTimedOutMessage(error);
  if (timedOut) return timedOut;
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : fallback;
  switch (errorCode(error)) {
    case 'pin_limit_reached':
      return `Este canal ya tiene ${MAX_PINNED_MESSAGES} mensajes fijados. Desfijá alguno para fijar otro.`;
    case 'missing_permission':
      return 'No tenés permiso para fijar mensajes en este canal.';
    case 'not_found':
      return 'El mensaje ya no está disponible.';
  }
  return getUserErrorMessage(error, fallback);
};
