import { ApiError } from '../api/client';

/** `error.code` con el que discordia-messaging rechaza (422) un mensaje con palabras prohibidas. */
export const BLOCKED_WORDS_CODE = 'blocked_words';

/** Tope de palabras por servidor y largo de cada una (los valida discordia-servers). */
export const MAX_BLOCKED_WORDS = 100;
export const MAX_BLOCKED_WORD_LENGTH = 32;

const WORD_RE = /^[\p{L}\p{M}\p{N}]+$/u;

/** Forma en que servers guarda cada palabra: sin espacios externos y en minúsculas. */
export const normalizeBlockedWord = (word: string): string =>
  word.trim().normalize('NFC').toLowerCase();

/** Clave de comparación (minúsculas, sin tildes): "camión" y "camion" son la misma palabra. */
export const foldBlockedWord = (word: string): string =>
  word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Valida una palabra antes de agregarla a la lista, con las reglas de servers.
 * Devuelve el motivo para mostrar o `null` si es válida.
 */
export const blockedWordProblem = (word: string, current: readonly string[]): string | null => {
  const normalized = normalizeBlockedWord(word);
  if (normalized.length === 0) return 'Escribí una palabra.';
  if (!WORD_RE.test(normalized)) {
    return 'Tiene que ser una sola palabra, solo con letras o números.';
  }
  if ([...normalized].length > MAX_BLOCKED_WORD_LENGTH) {
    return `La palabra puede tener hasta ${MAX_BLOCKED_WORD_LENGTH} caracteres.`;
  }
  const key = foldBlockedWord(normalized);
  if (current.some((item) => foldBlockedWord(item) === key))
    return 'Esa palabra ya está en la lista.';
  if (current.length >= MAX_BLOCKED_WORDS) {
    return `La lista puede tener hasta ${MAX_BLOCKED_WORDS} palabras.`;
  }
  return null;
};

/**
 * Palabras prohibidas que hicieron rechazar el mensaje, o `null` si el error no
 * es el 422 `blocked_words` de messaging. Puede venir `[]` si el servidor no
 * informó cuáles.
 */
export const blockedWordsFromError = (error: unknown): string[] | null => {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const nested = error.body?.error;
  if (typeof nested !== 'object' || nested === null) return null;
  const { code, words } = nested as { code?: unknown; words?: unknown };
  if (code !== BLOCKED_WORDS_CODE) return null;
  return Array.isArray(words)
    ? words.filter((word): word is string => typeof word === 'string' && word.length > 0)
    : [];
};

/** Motivo que se le muestra al autor (CA1). */
export const blockedWordsMessage = (words: readonly string[]): string => {
  if (words.length === 0) return 'El mensaje tiene palabras prohibidas en este servidor.';
  const list = words.map((word) => `«${word}»`).join(', ');
  return words.length === 1
    ? `El mensaje tiene una palabra prohibida en este servidor: ${list}.`
    : `El mensaje tiene palabras prohibidas en este servidor: ${list}.`;
};
