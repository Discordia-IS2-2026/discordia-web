import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * "Está escribiendo…" (ver docs/contracts de discordia-messaging). Es efímero:
 * el que escribe avisa como mucho cada TYPING_NOTIFY_INTERVAL_MS y el resto
 * muestra el aviso hasta TYPING_TTL_MS después del último. No hay "dejó de
 * escribir": el aviso se borra solo, o al llegar el mensaje de ese autor.
 */
export const TYPING_NOTIFY_INTERVAL_MS = 3_000;
/** Más que el intervalo de aviso, para que no parpadee entre un aviso y el siguiente. */
export const TYPING_TTL_MS = 8_000;

/** userId -> instante (ms) en que vence su aviso. */
export type TypingState = Readonly<Record<string, number>>;

export const typingStarted = (state: TypingState, userId: string, now: number): TypingState => ({
  ...state,
  [userId]: now + TYPING_TTL_MS,
});

export const typingStopped = (state: TypingState, userId: string): TypingState => {
  if (!(userId in state)) return state;
  return Object.fromEntries(Object.entries(state).filter(([id]) => id !== userId));
};

/** Saca los vencidos; devuelve el mismo objeto si no cambió nada (evita renders). */
export const pruneTyping = (state: TypingState, now: number): TypingState => {
  const alive = Object.entries(state).filter(([, expiresAt]) => expiresAt > now);
  return alive.length === Object.keys(state).length ? state : Object.fromEntries(alive);
};

/** Quiénes escriben, en el orden en que empezaron (estable entre avisos). */
export const typingUserIds = (state: TypingState): string[] => Object.keys(state);

/** Texto del aviso, estilo Discord. `null` si nadie escribe. */
export const formatTypingText = (names: string[]): string | null => {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} está escribiendo…`;
  if (names.length === 2) return `${names[0]} y ${names[1]} están escribiendo…`;
  if (names.length === 3) return `${names[0]}, ${names[1]} y ${names[2]} están escribiendo…`;
  return 'Varias personas están escribiendo…';
};

/**
 * Throttle del lado del que escribe: llama a `emit` como mucho una vez cada
 * TYPING_NOTIFY_INTERVAL_MS por clave (canal o conversación). `reset(key)` se usa
 * al enviar: el próximo carácter vuelve a avisar enseguida.
 */
export const createTypingNotifier = (emit: (key: string) => void, now: () => number = Date.now) => {
  const last = new Map<string, number>();
  return {
    notify(key: string) {
      const at = now();
      const previous = last.get(key);
      if (previous !== undefined && at - previous < TYPING_NOTIFY_INTERVAL_MS) return;
      last.set(key, at);
      emit(key);
    },
    reset(key: string) {
      last.delete(key);
    },
  };
};

export interface TypingUsers {
  /** Otros usuarios escribiendo ahora, en orden de llegada. */
  userIds: string[];
  started: (userId: string) => void;
  stopped: (userId: string) => void;
  clear: () => void;
}

/** Estado de quién escribe, con el vencimiento resuelto por un único timer. */
export function useTypingUsers(): TypingUsers {
  const [state, setState] = useState<TypingState>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const expirations = Object.values(state);
    if (expirations.length === 0) return;
    const next = Math.min(...expirations);
    timerRef.current = setTimeout(
      () => setState((current) => pruneTyping(current, Date.now())),
      Math.max(0, next - Date.now()) + 20,
    );
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [state]);

  const started = useCallback(
    (userId: string) => setState((current) => typingStarted(current, userId, Date.now())),
    [],
  );
  const stopped = useCallback(
    (userId: string) => setState((current) => typingStopped(current, userId)),
    [],
  );
  const clear = useCallback(
    () => setState((current) => (Object.keys(current).length ? {} : current)),
    [],
  );

  const userIds = useMemo(() => typingUserIds(state), [state]);
  return { userIds, started, stopped, clear };
}
