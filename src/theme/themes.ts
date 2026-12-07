import type { Appearance, ThemeId } from '@discordia/core';

/**
 * Colores base de un tema. El resto de la paleta (superficies, escala del
 * primario) se deriva de estos con color-mix, así los temas predefinidos y el
 * personalizado salen del mismo cálculo y siempre son coherentes entre sí.
 */
export interface ThemeColors {
  /** Fondo más profundo (oscuro): de acá salen todas las superficies. */
  background: string;
  /** Color de marca: botones, enlaces, selección. */
  accent: string;
  /** Segundo color de los degradados. */
  secondary: string;
  /** Las tres manchas de la aurora de las pantallas de bienvenida. */
  aurora: [string, string, string];
}

export interface ThemePreset {
  id: Exclude<ThemeId, 'custom'>;
  name: string;
  description: string;
  colors: ThemeColors;
}

export const DEFAULT_THEME_ID: ThemeId = 'default';

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'default',
    name: 'Discordia',
    description: 'El índigo y violeta de siempre.',
    // Solo para la vista previa: el tema por defecto usa los tokens de tokens.css.
    colors: {
      background: '#090a10',
      accent: '#615fff',
      secondary: '#8e51ff',
      aurora: ['#4f39f6', '#a800b7', '#009689'],
    },
  },
  {
    id: 'crimson',
    name: 'Rojo y negro',
    description: 'Negro profundo con rojo intenso.',
    colors: {
      background: '#0a0607',
      accent: '#e11d2e',
      secondary: '#9f1239',
      aurora: ['#b91c1c', '#4c0519', '#7f1d1d'],
    },
  },
  {
    id: 'pastel-pink',
    name: 'Rosa pastel',
    description: 'Tonos suaves de rosa y lila.',
    colors: {
      background: '#161015',
      accent: '#e879b9',
      secondary: '#c084fc',
      aurora: ['#f9a8d4', '#c4b5fd', '#fbcfe8'],
    },
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    description: 'Magenta y violeta de los 80, con un toque cian.',
    colors: {
      background: '#100a20',
      accent: '#ff2fb3',
      secondary: '#7b2cff',
      aurora: ['#ff2fb3', '#7b2cff', '#00d4ff'],
    },
  },
  {
    id: 'fire',
    name: 'Rojo y amarillo',
    description: 'Fuego: rojo con destellos dorados.',
    colors: {
      background: '#0f0805',
      accent: '#e8401c',
      secondary: '#f59e0b',
      aurora: ['#dc2626', '#f59e0b', '#7c2d12'],
    },
  },
  {
    id: 'neon',
    name: 'Neón',
    description: 'Cian eléctrico, verde lima y violeta sobre negro.',
    colors: {
      background: '#05070a',
      accent: '#00a8e8',
      secondary: '#b026ff',
      aurora: ['#00f0ff', '#39ff14', '#b026ff'],
    },
  },
  {
    id: 'frutiger-aero',
    name: 'Frutiger Aero',
    description: 'Rosa brillante y negro, con reflejos acuosos.',
    colors: {
      background: '#0b0709',
      accent: '#ff4f9a',
      secondary: '#ff8cc6',
      aurora: ['#ff4f9a', '#ffc2df', '#4fc9ff'],
    },
  },
  {
    id: 'spooky',
    name: 'Spooky',
    description: 'Naranja calabaza y violeta de Halloween.',
    colors: {
      background: '#0d0812',
      accent: '#f26b0f',
      secondary: '#7c3aed',
      aurora: ['#f97316', '#7c3aed', '#3b0764'],
    },
  },
  {
    id: 'christmas',
    name: 'Navideño',
    description: 'Rojo y verde de Navidad.',
    colors: {
      background: '#060f0a',
      accent: '#d92626',
      secondary: '#15803d',
      aurora: ['#dc2626', '#16a34a', '#14532d'],
    },
  },
];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value: string | null | undefined): value is string =>
  typeof value === 'string' && HEX.test(value);

/** Luminancia relativa (WCAG) de un `#rrggbb`. */
export function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Contraste (WCAG) entre dos `#rrggbb`. */
export function contrastRatio(first: string, second: string): number {
  const [light, dark] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Toda la interfaz usa texto claro: un fondo personalizado tiene que ser oscuro
 * para que se pueda leer (texto blanco con contraste AA, 4.5:1, sobre el fondo
 * más claro que se deriva de él).
 */
export const MAX_CUSTOM_BACKGROUND_LUMINANCE = 0.03;
export const isReadableBackground = (hex: string) =>
  relativeLuminance(hex) <= MAX_CUSTOM_BACKGROUND_LUMINANCE;

/** Los botones primarios llevan texto blanco: avisar si el acento es muy claro. */
export const hasReadableAccent = (hex: string) => contrastRatio(hex, '#ffffff') >= 3;

/** Colores de un tema personalizado a partir del acento y el fondo elegidos. */
export function customThemeColors(accent: string, background: string): ThemeColors {
  return {
    background,
    accent,
    secondary: `color-mix(in oklch, ${accent} 70%, ${background})`,
    aurora: [
      accent,
      `color-mix(in oklch, ${accent} 55%, black)`,
      `color-mix(in oklch, ${accent} 50%, white)`,
    ],
  };
}

const lighten = (color: string, amount: number) =>
  `color-mix(in oklab, ${color}, white ${amount}%)`;
const darken = (color: string, amount: number) => `color-mix(in oklab, ${color}, black ${amount}%)`;

/**
 * Variables CSS (los tokens semánticos de tokens.css) que pisa un tema. Las
 * proporciones reproducen la escala del tema por defecto: cada superficie es el
 * fondo un poco más claro que la anterior.
 */
export function themeVariables(colors: ThemeColors): Record<string, string> {
  const { background, accent, secondary, aurora } = colors;
  return {
    '--color-surface-base': background,
    '--color-surface-sunken': lighten(background, 3),
    '--color-surface-panel': lighten(background, 5),
    '--color-surface': lighten(background, 7),
    '--color-surface-header': lighten(background, 9.5),
    '--color-surface-raised': lighten(background, 13),
    '--color-field': lighten(background, 17),
    '--color-bubble-incoming': lighten(background, 15),
    '--color-surface-chip': lighten(background, 20),
    '--color-surface-strong': lighten(background, 28),
    '--color-surface-tooltip': darken(background, 40),
    '--color-primary-200': lighten(accent, 65),
    '--color-primary-300': lighten(accent, 42),
    '--color-primary-400': lighten(accent, 20),
    '--color-primary-500': accent,
    '--color-primary-600': darken(accent, 14),
    '--color-secondary-500': secondary,
    '--color-secondary-600': darken(secondary, 12),
    '--color-secondary-700': darken(secondary, 24),
    '--color-aurora-1': aurora[0],
    '--color-aurora-2': aurora[1],
    '--color-aurora-3': aurora[2],
  };
}

export const THEME_VARIABLE_NAMES = Object.keys(
  themeVariables(THEME_PRESETS[0].colors),
) as readonly string[];

/**
 * Colores a aplicar para una apariencia, o `null` para el tema por defecto (los
 * tokens de tokens.css, sin pisar nada). Un "custom" sin colores válidos o un id
 * desconocido (backend más nuevo) caen al tema por defecto.
 */
export function resolveThemeColors(appearance: Appearance | null | undefined): ThemeColors | null {
  if (!appearance || appearance.theme === 'default') return null;
  if (appearance.theme === 'custom') {
    const { custom_accent: accent, custom_background: background } = appearance;
    return isHexColor(accent) && isHexColor(background)
      ? customThemeColors(accent, background)
      : null;
  }
  return THEME_PRESETS.find((preset) => preset.id === appearance.theme)?.colors ?? null;
}
