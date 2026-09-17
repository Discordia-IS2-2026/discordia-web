import { useMemo, useState } from 'react';

import { AuthContext } from './AuthContext';
import { getStoredUser, isValidDemoUserId, removeStoredUser, storeUser } from './authStorage';
import type { PropsWithChildren } from 'react';
import type { DemoUser } from '../types/auth';

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<DemoUser | null>(getStoredUser);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      login: (userId: string) => {
        const normalizedUserId = userId.trim().toLowerCase();

        if (!isValidDemoUserId(normalizedUserId)) {
          throw new Error('A valid user UUID is required.');
        }

        const nextUser = { id: normalizedUserId };
        storeUser(nextUser);
        setUser(nextUser);
      },
      logout: () => {
        removeStoredUser();
        setUser(null);
      },
    }),
    [user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
