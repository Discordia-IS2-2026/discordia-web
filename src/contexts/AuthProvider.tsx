import { useEffect, useMemo, useState } from 'react';

import { authApi } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';
import { AuthContext } from './AuthContext';
import { AUTH_SESSION_KEY, getStoredSession, removeStoredSession, storeSession } from './authStorage';
import type { PropsWithChildren } from 'react';
import type { AuthSession, RegisteredUser } from '../types/auth';

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<RegisteredUser | null>(
    () => getStoredSession()?.user ?? null,
  );

  // Sincroniza pestanas del mismo navegador: si otra pestana cierra sesion
  // (logout manual o un reset de contraseña que invalida la sesion vieja),
  // esta pestana se entera via el evento `storage` y se desloguea tambien.
  useEffect(() => {
    function handleStorageChange(event: StorageEvent) {
      if (event.key !== AUTH_SESSION_KEY) {
        return;
      }

      setUser(getStoredSession()?.user ?? null);
    }

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Si cualquier llamada autenticada vuelve con 401 (el access token ya no
  // es valido - expiro o se reviso desde otra pestaña/navegador), limpiamos
  // la sesion local aunque esta pestaña todavia se creyera logueada. Sin
  // llamar a authApi.logout: el token ya esta muerto del lado del server,
  // no tiene sentido intentar revocarlo de nuevo.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      removeStoredSession();
      setUser(null);
    });

    return () => setUnauthorizedHandler(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      login: (session: AuthSession) => {
        storeSession(session);
        setUser(session.user);
      },
      logout: () => {
        const session = getStoredSession();
        removeStoredSession();
        setUser(null);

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
    [user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}