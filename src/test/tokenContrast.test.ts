import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Contraste WCAG de los tokens de color: el texto de la app se arma solo con
 * estos pares, así que alcanza con verificarlos acá (jsdom no resuelve var()).
 */
const css = readFileSync('src/styles/tokens.css', 'utf8');

function raw(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`Token ${name} no encontrado`);
  const value = match[1].trim();
  const reference = /^var\(--([\w-]+)\)$/.exec(value);
  return reference ? raw(reference[1]) : value;
}

/** sRGB lineal [0..1] de un hex o de un oklch(L% C H). */
function linearRgb(value: string): number[] {
  if (value.startsWith('#')) {
    const hex =
      value.length === 4 ? [...value.slice(1)].map((c) => c + c).join('') : value.slice(1);
    return [0, 2, 4].map((i) => {
      const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
  }
  const [l, c, h] = /oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)/.exec(value)!.slice(1).map(Number);
  const L = l / 100;
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ].map((channel) => Math.min(1, Math.max(0, channel)));
}

const luminance = (token: string) => {
  const [r, g, b] = linearRgb(raw(`color-${token}`));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (foreground: string, background: string) => {
  const [a, b] = [luminance(foreground), luminance(background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const SURFACES = ['surface-sunken', 'surface', 'surface-header', 'surface-raised', 'field'];

describe('contraste de los tokens', () => {
  it.each([
    'fg',
    'fg-soft',
    'fg-secondary',
    'fg-muted',
    'primary-200',
    'danger-300',
    'success-400',
    'warning-300',
  ])('%s es legible (4.5:1) sobre todas las superficies', (text) => {
    for (const surface of SURFACES) expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('el texto secundario (horas, metadatos) cumple 3:1', () => {
    for (const surface of SURFACES)
      expect(contrast('fg-subtle', surface)).toBeGreaterThanOrEqual(3);
  });

  it('los botones llenos tienen texto blanco legible (texto bold, 3:1)', () => {
    for (const fill of ['primary-500', 'danger-500'])
      expect(contrast('fg', fill)).toBeGreaterThanOrEqual(3);
  });
});
