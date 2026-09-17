import { useMemo, useState } from 'react';

import { AuthContext } from './AuthContext';
import { getStoredToken, removeStoredToken, storeToken } from './authStorage';
import type { PropsWithChildren } from 'react';

export function AuthProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(getStoredToken);

  const value = useMemo(
    () => ({
      token,
      isAuthenticated: token !== null,
      login: (nextToken: string) => {
        storeToken(nextToken);
        setToken(nextToken);
      },
      logout: () => {
        removeStoredToken();
        setToken(null);
      },
    }),
    [token],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
