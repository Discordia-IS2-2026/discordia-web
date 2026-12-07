import { describe, expect, it, vi } from 'vitest';

import {
  TYPING_NOTIFY_INTERVAL_MS,
  TYPING_TTL_MS,
  createTypingNotifier,
  formatTypingText,
  pruneTyping,
  typingStarted,
  typingStopped,
  typingUserIds,
} from './typing';

describe('estado de "está escribiendo"', () => {
  it('un aviso vence a los TYPING_TTL_MS y uno nuevo lo extiende', () => {
    let state = typingStarted({}, 'ana', 1_000);
    expect(pruneTyping(state, 1_000 + TYPING_TTL_MS - 1)).toBe(state);
    expect(pruneTyping(state, 1_000 + TYPING_TTL_MS)).toEqual({});

    state = typingStarted(state, 'ana', 5_000);
    expect(typingUserIds(pruneTyping(state, 1_000 + TYPING_TTL_MS))).toEqual(['ana']);
  });

  it('conserva el orden de llegada aunque lleguen avisos nuevos', () => {
    let state = typingStarted({}, 'ana', 0);
    state = typingStarted(state, 'beto', 10);
    state = typingStarted(state, 'ana', 20);
    expect(typingUserIds(state)).toEqual(['ana', 'beto']);
  });

  it('typingStopped saca solo a ese usuario y no cambia el objeto si no estaba', () => {
    const state = typingStarted(typingStarted({}, 'ana', 0), 'beto', 0);
    expect(typingUserIds(typingStopped(state, 'ana'))).toEqual(['beto']);
    expect(typingStopped(state, 'carla')).toBe(state);
  });
});

describe('formatTypingText', () => {
  it.each([
    [[], null],
    [['Ana'], 'Ana está escribiendo…'],
    [['Ana', 'Beto'], 'Ana y Beto están escribiendo…'],
    [['Ana', 'Beto', 'Carla'], 'Ana, Beto y Carla están escribiendo…'],
    [['Ana', 'Beto', 'Carla', 'Dani'], 'Varias personas están escribiendo…'],
  ])('%j -> %s', (names, text) => {
    expect(formatTypingText(names)).toBe(text);
  });
});

describe('createTypingNotifier', () => {
  it('avisa como mucho una vez por intervalo y por clave', () => {
    let now = 0;
    const emit = vi.fn();
    const notifier = createTypingNotifier(emit, () => now);

    notifier.notify('canal-1');
    notifier.notify('canal-1');
    notifier.notify('canal-2');
    expect(emit.mock.calls).toEqual([['canal-1'], ['canal-2']]);

    now = TYPING_NOTIFY_INTERVAL_MS - 1;
    notifier.notify('canal-1');
    expect(emit).toHaveBeenCalledTimes(2);

    now = TYPING_NOTIFY_INTERVAL_MS;
    notifier.notify('canal-1');
    expect(emit).toHaveBeenCalledTimes(3);
  });

  it('reset (al enviar) permite volver a avisar enseguida', () => {
    const emit = vi.fn();
    const notifier = createTypingNotifier(emit, () => 0);
    notifier.notify('c');
    notifier.reset('c');
    notifier.notify('c');
    expect(emit).toHaveBeenCalledTimes(2);
  });
});
