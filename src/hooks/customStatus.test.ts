import { describe, expect, it } from 'vitest';

import { formatCustomStatus, hasCustomStatus } from '@discordia/core';

describe('customStatus', () => {
  it('combina emoji y texto con un solo espacio', () => {
    expect(
      formatCustomStatus({ custom_status: 'Programando', custom_status_emoji: '💻' }),
    ).toBe('💻 Programando');
  });

  it('permite un estado solo con emoji', () => {
    expect(formatCustomStatus({ custom_status: null, custom_status_emoji: '🔥' })).toBe(
      '🔥',
    );
    expect(hasCustomStatus({ custom_status_emoji: '🔥' })).toBe(true);
  });

  it('permite un estado solo con texto', () => {
    expect(formatCustomStatus({ custom_status: 'En llamada' })).toBe('En llamada');
    expect(hasCustomStatus({ custom_status: 'En llamada' })).toBe(true);
  });

  it('devuelve vacio cuando no hay estado (CA2)', () => {
    expect(formatCustomStatus(null)).toBe('');
    expect(formatCustomStatus({})).toBe('');
    expect(
      formatCustomStatus({ custom_status: '   ', custom_status_emoji: '' }),
    ).toBe('');
    expect(hasCustomStatus({ custom_status: null, custom_status_emoji: null })).toBe(
      false,
    );
  });

  it('recorta el texto y el emoji', () => {
    expect(
      formatCustomStatus({ custom_status: '  Viendo series  ', custom_status_emoji: ' 📺 ' }),
    ).toBe('📺 Viendo series');
  });
});
