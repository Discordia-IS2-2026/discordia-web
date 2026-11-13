import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';

interface FullscreenResult {
  isFullscreen: boolean;
  toggle: () => void;
}

/** Algunos navegadores viejos devuelven `undefined` en vez de una promesa. */
function ignoreRejection(result: Promise<void> | void) {
  if (result && typeof result.catch === 'function') void result.catch(() => undefined);
}

/**
 * Pantalla completa para un cuadro de video: el mismo boton entra y sale.
 *
 * El estado sale de `document.fullscreenElement` (y de `fullscreenchange`), no de un
 * contador propio: asi el boton tambien se actualiza cuando el usuario sale con Escape o
 * con el gesto del navegador.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>): FullscreenResult {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () =>
      setIsFullscreen(Boolean(ref.current && document.fullscreenElement === ref.current));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [ref]);

  const toggle = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    if (document.fullscreenElement === element) {
      ignoreRejection(document.exitFullscreen?.());
      return;
    }
    ignoreRejection(element.requestFullscreen?.());
  }, [ref]);

  return { isFullscreen, toggle };
}
