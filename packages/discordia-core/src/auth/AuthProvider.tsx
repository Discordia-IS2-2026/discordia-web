import { useCallback, useEffect, useMemo, useState } from 'react';

import { getDiscordiaConfig } from '../config';

import { authApi, isMfaChallenge } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';
import { AuthContext } from './AuthContext';
import { clearThreadCache } from '../notifications/channelPlaces';
import { AUTH_SESSION_KEY, getStoredSession, removeStoredSession, storeSession } from './authStorage';
import {
  getStoredRecoveryCodeNotice,
  removeStoredRecoveryCodeNotice,
  storeRecoveryCodeNotice,
} from './recoveryCodeNoticeStorage';
import type { PropsWithChildren } from 'react';
import type {
  AuthSession,
  LoginInput,
  RecoveryCodeNotice,
  RegisteredUser,
  SignInResult,
} from '../types/auth';

export function AuthProvider({ children }: PropsWithChildren) {
  const storage = getDiscordiaConfig().storage;
  const [user, setUser] = useState<RegisteredUser | null>(
    () => getStoredSession()?.user ?? null,
  );
  const [accessToken, setAccessToken] = useState<string | null>(
    () => getStoredSession()?.access_token ?? null,
  );
  // Persistido: el aviso del código de recuperación sigue visible si se recarga la página.
  const [recoveryCodeNotice, setRecoveryCodeNotice] = useState<RecoveryCodeNotice | null>(
    () => getStoredRecoveryCodeNotice(),
  );

  const clearRecoveryCodeNotice = useCallback(() => {
    removeStoredRecoveryCodeNotice();
    setRecoveryCodeNotice(null);
  }, []);

  const login = useCallback(
    (session: AuthSession) => {
      clearRecoveryCodeNotice();
      storeSession(session);
      setUser(session.user);
      setAccessToken(session.access_token);
    },
    [clearRecoveryCodeNotice],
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

  // Los hilos resueltos (nombre y padre) dependen de lo que ve cada usuario.
  const userId = user?.id ?? null;
  useEffect(() => clearThreadCache(), [userId]);

  // Si cualquier llamada autenticada vuelve con 401 (el access token ya no
  // es valido - expiro o se reviso desde otra pestaña/navegador), limpiamos
  // la sesion local aunque esta pestaña todavia se creyera logueada. Sin
  // llamar a authApi.logout: el token ya esta muerto del lado del server,
  // no tiene sentido intentar revocarlo de nuevo.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      removeStoredSession();
      clearRecoveryCodeNotice();
      setUser(null);
      setAccessToken(null);
    });

    return () => setUnauthorizedHandler(null);
  }, [clearRecoveryCodeNotice]);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: user !== null,
      login,
      signIn: async (input: LoginInput): Promise<SignInResult> => {
        const response = await authApi.loginWithPassword(input);
        if (isMfaChallenge(response)) {
          return {
            status: 'mfa_required',
            mfaToken: response.mfa_token,
            expiresIn: response.expires_in,
          };
        }
        login(response);
        return { status: 'authenticated' };
      },
      completeMfaLogin: async (mfaToken: string, code: string) => {
        const session = await authApi.loginTwoFactor({ mfa_token: mfaToken, code });
        const { recovery_code_used, recovery_codes_remaining, ...authSession } = session;
        login(authSession);
        if (recovery_code_used) {
          const notice = { recoveryCodesRemaining: recovery_codes_remaining };
          storeRecoveryCodeNotice(notice);
          setRecoveryCodeNotice(notice);
        }
        return session;
      },
      recoveryCodeNotice,
      dismissRecoveryCodeNotice: clearRecoveryCodeNotice,
      logout: () => {
        const session = getStoredSession();
        removeStoredSession();
        clearRecoveryCodeNotice();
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
    [user, accessToken, login, recoveryCodeNotice, clearRecoveryCodeNotice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}