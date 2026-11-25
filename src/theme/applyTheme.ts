import type { Appearance } from '@discordia/core';

import { THEME_VARIABLE_NAMES, resolveThemeColors, themeVariables } from './themes';

const STORAGE_KEY = 'discordia:appearance';

/**
 * Pisa los tokens de color en <html>. Tailwind v4 compila cada clase contra
 * `var(--color-*)`, así que cambiar las variables recolorea toda la app en vivo,
 * incluidas las variantes con opacidad (`bg-primary-500/15`).
 */
export function applyAppearance(
  appearance: Appearance | null | undefined,
  root = document.documentElement,
) {
  const colors = resolveThemeColors(appearance);
  for (const name of THEME_VARIABLE_NAMES) root.style.removeProperty(name);
  if (colors) {
    for (const [name, value] of Object.entries(themeVariables(colors)))
      root.style.setProperty(name, value);
  }
  root.dataset.theme = colors && appearance ? appearance.theme : 'default';
}

/** Último tema usado en este navegador: se aplica antes del primer render. */
export function readCachedAppearance(): Appearance | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Appearance) : null;
  } catch {
    return null;
  }
}

export function cacheAppearance(appearance: Appearance | null) {
  try {
    if (appearance) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Sin storage (modo privado): el tema igual llega con el perfil. */
  }
}
