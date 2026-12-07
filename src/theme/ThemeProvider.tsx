import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { profileApi, useAuth } from '@discordia/core';
import type { Appearance, UpdateAppearanceInput } from '@discordia/core';

import { applyAppearance, cacheAppearance, readCachedAppearance } from './applyTheme';
import { ThemeContext } from './themeContext';
import type { ThemeContextValue } from './themeContext';

/**
 * Tema del cliente. Viene en el perfil propio (GET /users/me) y se guarda en la
 * cuenta (PUT /users/me/appearance), así sigue al usuario en todos sus
 * dispositivos. Se cachea en localStorage para pintarlo antes del primer render.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [appearance, setAppearance] = useState<Appearance | null>(() =>
    userId ? readCachedAppearance() : null,
  );
  const [preview, setPreview] = useState<Appearance | null>(null);
  const activeUser = useRef(userId);
  activeUser.current = userId;

  useEffect(() => {
    setPreview(null);
    if (!userId) {
      // Sin sesión (login, landing) se usa el tema por defecto.
      setAppearance(null);
      cacheAppearance(null);
      return;
    }
    let active = true;
    profileApi
      .getMe()
      .then((profile) => {
        if (!active || !profile.appearance) return;
        setAppearance(profile.appearance);
        cacheAppearance(profile.appearance);
      })
      // Sin perfil se queda con el tema cacheado.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    applyAppearance(preview ?? appearance);
  }, [appearance, preview]);

  const saveAppearance = useCallback(
    async (input: UpdateAppearanceInput) => {
      const previous = appearance;
      const owner = activeUser.current;
      const optimistic: Appearance = {
        theme: input.theme,
        custom_accent: input.custom_accent ?? previous?.custom_accent ?? null,
        custom_background: input.custom_background ?? previous?.custom_background ?? null,
      };
      setAppearance(optimistic);
      setPreview(null);
      try {
        const saved = await profileApi.updateAppearance(input);
        if (activeUser.current === owner) {
          setAppearance(saved);
          cacheAppearance(saved);
        }
        return saved;
      } catch (error) {
        if (activeUser.current === owner) setAppearance(previous);
        throw error;
      }
    },
    [appearance],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ appearance, saveAppearance, previewAppearance: setPreview }),
    [appearance, saveAppearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
