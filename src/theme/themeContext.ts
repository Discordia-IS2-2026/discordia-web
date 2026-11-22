import { createContext, useContext } from 'react';

import type { Appearance, UpdateAppearanceInput } from '@discordia/core';

export interface ThemeContextValue {
  /** Tema guardado en la cuenta (o el último de este navegador mientras carga). */
  appearance: Appearance | null;
  /** Guarda el tema en la cuenta; se aplica al instante y vuelve atrás si falla. */
  saveAppearance: (input: UpdateAppearanceInput) => Promise<Appearance>;
  /** Vista previa sin guardar (p. ej. mientras se eligen colores); `null` la quita. */
  previewAppearance: (appearance: Appearance | null) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}
