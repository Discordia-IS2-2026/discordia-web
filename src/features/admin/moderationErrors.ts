import { ApiError, getReviewErrorMessage } from '@discordia/core';

import { BAN_TARGET_ROLE_TOO_HIGH_DETAIL } from '../../components/banErrorMessages';
import { getOwnershipErrorMessage } from '../../components/ownershipErrors';

const byStatus: Record<number, string> = {
  401: 'Tu sesión venció. Volvé a iniciar sesión para continuar.',
  403: 'No tenés permiso para moderar este servidor.',
  429: 'Esperá un momento antes de volver a intentarlo.',
};

function moderationMessage(
  error: unknown,
  fallback: string,
  overrides: Partial<Record<number, string>> = {},
): string {
  if (!(error instanceof ApiError)) return fallback;
  // Va antes que la tabla: el 403 genérico ("sin permiso") no aplica a quien sí modera.
  if (error.status === 403 && error.body?.detail === BAN_TARGET_ROLE_TOO_HIGH_DETAIL) {
    return 'No podés moderar a alguien con un rol igual o superior al tuyo.';
  }
  return overrides[error.status] ?? byStatus[error.status] ?? fallback;
}

export const banErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudo banear al miembro. Probá de nuevo.', {
    400: 'No podés banearte a vos mismo.',
    404: 'El servidor ya no existe.',
    409: 'No se puede banear al propietario del servidor.',
  });

export const unbanErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudo desbanear. Probá de nuevo.', {
    403: 'No tenés permiso para desbanear en este servidor.',
  });

export const loadBlockedWordsErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudieron cargar las palabras prohibidas.', {
    403: 'No tenés permiso para ver las palabras prohibidas de este servidor.',
    404: 'El servidor ya no existe.',
  });

export const saveBlockedWordsErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudo guardar la lista. Probá de nuevo.', {
    400: 'Alguna palabra no es válida: tiene que ser una sola palabra de letras o números.',
    403: 'No tenés permiso para cambiar las palabras prohibidas de este servidor.',
    404: 'El servidor ya no existe.',
  });

export const loadBansErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudieron cargar los baneados.');

export const kickErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudo expulsar al miembro. Probá de nuevo.', {
    400: 'No podés expulsarte a vos mismo.',
    404: 'El miembro ya no pertenece al servidor o el servidor no está disponible.',
    409: 'No se puede expulsar al propietario o el servidor no permite esta operación ahora.',
  });

export const transferErrorMessage = (error: unknown) =>
  getOwnershipErrorMessage(error, 'No se pudo enviar la solicitud. Probá de nuevo.');

export const cancelTransferErrorMessage = (error: unknown) =>
  getOwnershipErrorMessage(error, 'No se pudo cancelar la solicitud. Probá de nuevo.');

export const respondTransferErrorMessage = (error: unknown) =>
  getOwnershipErrorMessage(error, 'No se pudo responder la solicitud. Probá de nuevo.');

export const reportReviewErrorMessage = getReviewErrorMessage;

export const reportsLoadErrorMessage = (error: unknown) =>
  moderationMessage(error, 'No se pudieron cargar los reportes.');

/** 404 al desbanear: otro moderador ya lo hizo, la lista estaba desactualizada. */
export const isAlreadyUnbanned = (error: unknown) =>
  error instanceof ApiError && error.status === 404;
