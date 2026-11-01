import { useCallback, useEffect, useRef, useState } from 'react';

export type ModerationStatus = 'idle' | 'confirming' | 'pending' | 'error';

interface UseModerationActionOptions<Target, Result> {
  /** La llamada al servicio de moderación. */
  run: (target: Target) => Promise<Result>;
  /** Traduce el error del backend a un mensaje para el usuario. */
  errorMessage: (error: unknown) => string;
  onSuccess?: (target: Target, result: Result) => void;
  /** Abre directamente la confirmación de este objetivo (diálogos que se montan para uno). */
  initialTarget?: Target;
}

/**
 * Ciclo de una acción de moderación: pedir confirmación → ejecutar → éxito o
 * error con reintento. Mientras está en curso no se puede cancelar ni repetir
 * (un doble clic no manda dos pedidos) y si el componente se desmonta, la
 * respuesta tardía se descarta.
 */
export function useModerationAction<Target, Result = unknown>({
  run,
  errorMessage,
  onSuccess,
  initialTarget,
}: UseModerationActionOptions<Target, Result>) {
  const [target, setTarget] = useState<Target | null>(initialTarget ?? null);
  const [status, setStatus] = useState<ModerationStatus>(
    initialTarget === undefined ? 'idle' : 'confirming',
  );
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const latest = useRef({ run, errorMessage, onSuccess });
  latest.current = { run, errorMessage, onSuccess };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const request = useCallback((next: Target) => {
    if (inFlight.current) return;
    setTarget(next);
    setError(null);
    setStatus('confirming');
  }, []);

  const cancel = useCallback(() => {
    if (inFlight.current) return;
    setTarget(null);
    setError(null);
    setStatus('idle');
  }, []);

  const confirm = useCallback(async () => {
    if (inFlight.current || target === null) return;
    inFlight.current = true;
    setStatus('pending');
    setError(null);
    try {
      const result = await latest.current.run(target);
      if (!mounted.current) return;
      setTarget(null);
      setStatus('idle');
      latest.current.onSuccess?.(target, result);
    } catch (caught) {
      if (!mounted.current) return;
      setError(latest.current.errorMessage(caught));
      setStatus('error');
    } finally {
      inFlight.current = false;
    }
  }, [target]);

  return {
    target,
    status,
    error,
    isOpen: target !== null,
    isPending: status === 'pending',
    request,
    confirm,
    cancel,
  };
}
