import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  extractEmojis,
  rememberEmojisInText,
  rememberReaction,
  useRecentReactions,
} from './recentEmojis';

const PARTY = '<:party_blob:0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d>';

describe('extractEmojis', () => {
  it('encuentra emojis Unicode y personalizados en orden', () => {
    expect(extractEmojis(`hola 😀 qué tal ${PARTY} ❤️ 👍🏽 🇦🇷 1️⃣ 👨‍👩‍👧`)).toEqual([
      '😀',
      PARTY,
      '❤️',
      '👍🏽',
      '🇦🇷',
      '1️⃣',
      '👨‍👩‍👧',
    ]);
  });

  it('ignora texto sin emojis, dígitos y símbolos sin presentación emoji', () => {
    expect(extractEmojis('Precio: 100 © 2026 ™ #1 :)')).toEqual([]);
  });
});

describe('emojis recientes', () => {
  beforeEach(() => window.localStorage.clear());

  it('suma los emojis escritos en un mensaje, adelante de las reacciones', () => {
    const { result } = renderHook(() => useRecentReactions());
    act(() => rememberReaction('🎉'));
    act(() => rememberEmojisInText('listo 🔥 dale 😂 🔥'));
    expect(result.current.slice(0, 3)).toEqual(['🔥', '😂', '🎉']);
  });

  it('un mensaje sin emojis no cambia la lista', () => {
    const { result } = renderHook(() => useRecentReactions());
    act(() => rememberReaction('🎉'));
    const before = result.current;
    act(() => rememberEmojisInText('sin emojis'));
    expect(result.current).toBe(before);
  });
});
