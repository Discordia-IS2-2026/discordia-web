import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/client';
import {
  blockedWordProblem,
  blockedWordsFromError,
  blockedWordsMessage,
  foldBlockedWord,
  normalizeBlockedWord,
} from './blockedWords';

const blocked = (words?: unknown) =>
  new ApiError('message contains words blocked in this server', 422, {
    error: { code: 'blocked_words', message: 'x', ...(words === undefined ? {} : { words }) },
  });

describe('blockedWordsFromError', () => {
  it('devuelve las palabras del 422 blocked_words de messaging', () => {
    expect(blockedWordsFromError(blocked(['troll', 'camión']))).toEqual(['troll', 'camión']);
  });

  it('tolera que no vengan las palabras o vengan mal', () => {
    expect(blockedWordsFromError(blocked())).toEqual([]);
    expect(blockedWordsFromError(blocked('troll'))).toEqual([]);
    expect(blockedWordsFromError(blocked(['troll', 3, '']))).toEqual(['troll']);
  });

  it('ignora cualquier otro error', () => {
    expect(blockedWordsFromError(new Error('offline'))).toBeNull();
    expect(blockedWordsFromError(new ApiError('x', 403, null))).toBeNull();
    expect(blockedWordsFromError(new ApiError('x', 422, { detail: 'otro 422' }))).toBeNull();
    expect(
      blockedWordsFromError(new ApiError('x', 422, { error: { code: 'invalid_content' } })),
    ).toBeNull();
    expect(
      blockedWordsFromError(new ApiError('x', 400, { error: { code: 'blocked_words' } })),
    ).toBeNull();
  });
});

describe('blockedWordsMessage', () => {
  it('informa el motivo con las palabras que chocaron', () => {
    expect(blockedWordsMessage(['troll'])).toBe(
      'El mensaje tiene una palabra prohibida en este servidor: «troll».',
    );
    expect(blockedWordsMessage(['troll', 'spoiler'])).toBe(
      'El mensaje tiene palabras prohibidas en este servidor: «troll», «spoiler».',
    );
    expect(blockedWordsMessage([])).toBe('El mensaje tiene palabras prohibidas en este servidor.');
  });
});

describe('blockedWordProblem', () => {
  it('acepta una palabra nueva y la normaliza como servers', () => {
    expect(blockedWordProblem('  Troll ', [])).toBeNull();
    expect(normalizeBlockedWord('  CAMIÓN ')).toBe('camión');
    expect(foldBlockedWord('Camión')).toBe('camion');
  });

  it('rechaza vacías, frases, símbolos, largas, repetidas y listas llenas', () => {
    expect(blockedWordProblem('   ', [])).toBe('Escribí una palabra.');
    expect(blockedWordProblem('dos palabras', [])).toMatch(/una sola palabra/);
    expect(blockedWordProblem('p.u.n.t.o', [])).toMatch(/una sola palabra/);
    expect(blockedWordProblem('a'.repeat(33), [])).toMatch(/hasta 32/);
    expect(blockedWordProblem('CAMION', ['camión'])).toBe('Esa palabra ya está en la lista.');
    const full = Array.from({ length: 100 }, (_, index) => `w${index}`);
    expect(blockedWordProblem('nueva', full)).toMatch(/hasta 100/);
  });
});
