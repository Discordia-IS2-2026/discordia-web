import { useEffect, useState } from 'react';

/**
 * Devuelve true solo si `active` lleva al menos `delayMs` seguido en true. Al pasar a
 * false se apaga en el acto. Sirve para no mostrar avisos de estados que duran un
 * instante (por ejemplo, el handshake del socket al cambiar de canal).
 */
export function useDelayedFlag(active: boolean, delayMs: number): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) {
      setElapsed(false);
      return;
    }
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);

  // `active &&`: si se apagó en este render, no esperar al efecto para ocultarlo.
  return active && elapsed;
}
