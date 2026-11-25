import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { profileApi } from '../api/profile';
import { useAuth } from '../auth/useAuth';
import type { SoundPreferences } from '../types/profile';
import { DEFAULT_SOUND_PREFERENCES } from './preferences';
import { SoundPreferencesContext } from './SoundPreferencesContext';
import type { SoundPreferencesContextValue } from './SoundPreferencesContext';

/**
 * Tono de llamada y sonido de mensaje del usuario. Vienen en el perfil propio
 * (GET /users/me) y se guardan en la cuenta (PUT /users/me/sounds), así son los
 * mismos en web y mobile. Hasta que carga el perfil se usan los predeterminados.
 */
export function SoundPreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [preferences, setPreferences] = useState<SoundPreferences>(DEFAULT_SOUND_PREFERENCES);
  const activeUser = useRef(userId);
  activeUser.current = userId;

  useEffect(() => {
    setPreferences(DEFAULT_SOUND_PREFERENCES);
    if (!userId) return;
    let active = true;
    profileApi
      .getMe()
      .then((profile) => {
        if (active && profile.sounds) setPreferences(profile.sounds);
      })
      // Sin perfil siguen los predeterminados.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  const save = useCallback(
    async (next: SoundPreferences) => {
      const previous = preferences;
      const owner = activeUser.current;
      setPreferences(next);
      try {
        const saved = await profileApi.updateSounds(next);
        if (activeUser.current === owner) setPreferences(saved);
        return saved;
      } catch (error) {
        if (activeUser.current === owner) setPreferences(previous);
        throw error;
      }
    },
    [preferences],
  );

  const value = useMemo<SoundPreferencesContextValue>(
    () => ({ preferences, save }),
    [preferences, save],
  );

  return (
    <SoundPreferencesContext.Provider value={value}>{children}</SoundPreferencesContext.Provider>
  );
}
