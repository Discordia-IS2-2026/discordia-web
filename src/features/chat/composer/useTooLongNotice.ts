import { useCallback, useEffect } from 'react';

import { useToast } from '../../../state/ToastContext';
import { MESSAGE_MAX_LENGTH } from '../messageFormat';

/** Clave fija: intentarlo varias veces reemplaza el mismo aviso en lugar de apilarlos. */
export const MESSAGE_TOO_LONG_TOAST_KEY = 'message-too-long';

export const messageTooLongNotice = (): string =>
  `No podés enviar mensajes de más de ${MESSAGE_MAX_LENGTH} caracteres.`;

/**
 * CA4 ("se indica el límite y no se envía"): además del contador, intentar enviar
 * pasado del límite (botón o Enter) muestra un aviso. Es el mismo toast que el del
 * aislamiento (mismo componente, tono y duración; `role="status"`, que se anuncia), y
 * se cierra solo al volver a MESSAGE_MAX_LENGTH o menos (o cuando vence, si antes).
 */
export function useTooLongNotice(tooLong: boolean): () => void {
  const toast = useToast();
  const { show, dismissKey } = toast;

  useEffect(() => {
    if (!tooLong) dismissKey(MESSAGE_TOO_LONG_TOAST_KEY);
  }, [tooLong, dismissKey]);

  return useCallback(() => {
    show(messageTooLongNotice(), { key: MESSAGE_TOO_LONG_TOAST_KEY });
  }, [show]);
}
