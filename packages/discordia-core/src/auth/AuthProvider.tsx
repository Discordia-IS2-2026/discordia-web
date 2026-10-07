import { useEffect, useMemo, useState } from 'react';

import { getDiscordiaConfig } from '../config';

import { authApi } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';
import { AuthContext } from './AuthContext';
import { AUTH_SESSION_KEY, getStoredSession, removeStoredSession, storeSession } from './authStorage';
import type { PropsWithChildren } from 'react';
import type { AuthSession, RegisteredUser } from '../types/auth';

export function AuthProvider({ children }: PropsWithChildren) {
  const storage = getDiscordiaConfig().storage;
  const [user, setUser] = useState<RegisteredUser | null>(
    () => getStoredSession()?.user ?? null,
  );
  const [accessToken, setAccessToken] = useState<string | null>(
    () => getStoredSession()?.access_token ?? null,
  );

  // Sincroniza instancias del mismo dispositivo (web: otras pestañas del
  // navegador via el evento `storage`). El adaptador decide si notifica.
  useEffect(() => {
    if (!storage.subscribe) {
      return;
    }

    return storage.subscribe(AUTH_SESSION_KEY, () => {
      const session = getStoredSession();
      setUser(session?.user ?? null);
      setAccessToken(session?.access_token ?? null);
    });
  }, [storage]);

  // Si cualquier llamada autenticada vuelve con 401 (el access token ya no
  // es valido - expiro o se reviso desde otra pestaña/navegador), limpiamos
  // la sesion local aunque esta pestaña todavia se creyera logueada. Sin
  // llamar a authApi.logout: el token ya esta muerto del lado del server,
  // no tiene sentido intentar revocarlo de nuevo.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      removeStoredSession();
      setUser(null);
      setAccessToken(null);
    });

    return () => setUnauthorizedHandler(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: user !== null,
      login: (session: AuthSession) => {
        storeSession(session);
        setUser(session.user);
        setAccessToken(session.access_token);
      },
      logout: () => {
        const session = getStoredSession();
        removeStoredSession();
        setUser(null);
        setAccessToken(null);

        if (session) {
          authApi.logout(session).catch(() => {}); //SI el server no nos contesta  dejamos la sesion cerrada igual.
        }
      },
      updateUser: (patch: Partial<RegisteredUser>) => {
        setUser((current) => {
          if (!current) return current;
          const updated = { ...current, ...patch };

          const session = getStoredSession();
          if (session) {
            storeSession({ ...session, user: updated });
          }

          return updated;
        });
      },
    }),
    [user, accessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}