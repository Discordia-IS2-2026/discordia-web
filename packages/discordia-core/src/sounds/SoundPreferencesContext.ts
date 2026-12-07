import { createContext } from 'react';

import type { SoundPreferences } from '../types/profile';
import { DEFAULT_SOUND_PREFERENCES } from './preferences';

export interface SoundPreferencesContextValue {
  /** Lo guardado en la cuenta (los predeterminados hasta que carga el perfil). */
  preferences: SoundPreferences;
  /** Guarda en la cuenta (optimista: si falla, vuelve a lo anterior y tira el error). */
  save: (preferences: SoundPreferences) => Promise<SoundPreferences>;
}

/** Sin provider (tests, pantallas sin sesión): predeterminados y guardar no hace nada. */
export const SoundPreferencesContext = createContext<SoundPreferencesContextValue>({
  preferences: DEFAULT_SOUND_PREFERENCES,
  save: async (preferences) => preferences,
});
