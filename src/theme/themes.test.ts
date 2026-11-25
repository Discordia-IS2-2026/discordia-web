import { afterEach, describe, expect, it } from 'vitest';

import { applyAppearance } from './applyTheme';
import {
  THEME_PRESETS,
  contrastRatio,
  hasReadableAccent,
  isReadableBackground,
  resolveThemeColors,
} from './themes';

afterEach(() => applyAppearance(null));

describe('temas', () => {
  it('ofrece el tema actual y los ocho nuevos, todos con fondo oscuro', () => {
    expect(THEME_PRESETS.map((preset) => preset.id)).toEqual([
      'default',
      'crimson',
      'pastel-pink',
      'synthwave',
      'fire',
      'neon',
      'frutiger-aero',
      'spooky',
      'christmas',
    ]);
    for (const preset of THEME_PRESETS)
      expect(isReadableBackground(preset.colors.background)).toBe(true);
  });

  it('el tema por defecto no pisa los tokens; un preset o custom sí', () => {
    expect(
      resolveThemeColors({ theme: 'default', custom_accent: null, custom_background: null }),
    ).toBeNull();
    expect(
      resolveThemeColors({ theme: 'synthwave', custom_accent: null, custom_background: null })
        ?.accent,
    ).toBe('#ff2fb3');
    expect(
      resolveThemeColors({
        theme: 'custom',
        custom_accent: '#00ff00',
        custom_background: '#000000',
      })?.accent,
    ).toBe('#00ff00');
  });

  it('un custom sin colores válidos cae al tema por defecto', () => {
    expect(
      resolveThemeColors({ theme: 'custom', custom_accent: null, custom_background: '#000000' }),
    ).toBeNull();
  });

  it('calcula contraste y legibilidad', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21);
    expect(isReadableBackground('#ffffff')).toBe(false);
    expect(hasReadableAccent('#fff7ae')).toBe(false);
    expect(hasReadableAccent('#615fff')).toBe(true);
  });

  it('aplica las variables en <html> y las quita al volver al tema por defecto', () => {
    const root = document.documentElement;
    applyAppearance({ theme: 'crimson', custom_accent: null, custom_background: null });
    expect(root.style.getPropertyValue('--color-primary-500')).toBe('#e11d2e');
    expect(root.style.getPropertyValue('--color-surface-base')).toBe('#0a0607');
    expect(root.dataset.theme).toBe('crimson');

    applyAppearance({ theme: 'default', custom_accent: null, custom_background: null });
    expect(root.style.getPropertyValue('--color-primary-500')).toBe('');
    expect(root.dataset.theme).toBe('default');
  });
});
