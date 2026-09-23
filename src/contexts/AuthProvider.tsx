import { useMemo, useState } from 'react';

import { authApi } from '../api/auth';
import { AuthContext } from './AuthContext';
import { getStoredSession, removeStoredSession, storeSession } from './authStorage';
import type { PropsWithChildren } from 'react';
import type { AuthSession, RegisteredUser } from '../types/auth';

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<RegisteredUser | null>(
    () => getStoredSession()?.user ?? null,
  );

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