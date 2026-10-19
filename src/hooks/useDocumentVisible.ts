import { useEffect, useState } from 'react';

/**
 * Espera antes de marcar leído, para no mandar un ack por cada mensaje de una
 * ráfaga. La comparten canales y conversaciones de DM.
 */
export const ACK_DEBOUNCE_MS = 500;

const isDocumentVisible = () => document.visibilityState === 'visible';

/** Re-renderiza al cambiar la visibilidad de la pestaña. */
export function useDocumentVisible(): boolean {
  const [isVisible, setIsVisible] = useState(isDocumentVisible);

  useEffect(() => {
    const update = () => setIsVisible(isDocumentVisible());
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  return isVisible;
}
