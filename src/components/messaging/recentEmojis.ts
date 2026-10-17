import { useSyncExternalStore } from 'react';

/**
 * Emojis usados recientemente para reaccionar. Se guardan en `localStorage`
 * (por navegador) y se comparten entre todas las filas de mensaje mediante un
 * pequeño store con suscriptores, para que la barra de sugerencias se actualice
 * al instante en toda la conversación.
 */

const STORAGE_KEY = 'discordia:recent-reactions';
const MAX_RECENT = 27;

/** Sugerencias por defecto cuando el usuario todavía no reaccionó nunca. */
export const DEFAULT_SUGGESTIONS = ['👍', '❤️', '😂', '🎉', '😮', '😢'];

const EMPTY: string[] = [];

let cachedRaw: string | null | undefined;
let cachedList: string[] = EMPTY;
const listeners = new Set<() => void>();

const parse = (raw: string | null): string[] => {
  if (!raw) return EMPTY;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string')
      : EMPTY;
  } catch {
    return EMPTY;
  }
};

const readRaw = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const getSnapshot = (): string[] => {
  const raw = readRaw();
  // Sólo devolvemos una referencia nueva cuando el contenido cambió, para que
  // `useSyncExternalStore` no entre en un bucle de renders.
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedList = parse(raw);
  }
  return cachedList;
};

const notify = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    notify();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
};

/** Registra un emoji como reciente (lo mueve al principio de la lista). */
export const rememberReaction = (emoji: string): void => {
  const trimmed = emoji.trim();
  if (!trimmed) return;
  const current = getSnapshot();
  const next = [trimmed, ...current.filter((value) => value !== trimmed)].slice(0, MAX_RECENT);
  cachedRaw = JSON.stringify(next);
  cachedList = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, cachedRaw);
  } catch {
    // Si `localStorage` no está disponible seguimos sólo en memoria.
  }
  notify();
};

export const useRecentReactions = (): string[] =>
  useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);

/** Devuelve las 3 sugerencias más probables para la barra rápida. */
export const quickSuggestions = (recent: string[]): string[] => {
  const source = recent.length > 0 ? recent : DEFAULT_SUGGESTIONS;
  return source.slice(0, 3);
};
