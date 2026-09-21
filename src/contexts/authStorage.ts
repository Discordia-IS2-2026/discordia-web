import type { AuthSession, RegisteredUser } from '../types/auth';

export const AUTH_SESSION_KEY = 'discordia.auth.session';
const LEGACY_DEMO_USER_ID_KEY = 'discordia.demo-auth.user-id';
const LEGACY_AUTH_TOKEN_KEY = 'discordia.auth.token';

export function getStoredSession(): AuthSession | null {
  try {
    localStorage.removeItem(LEGACY_DEMO_USER_ID_KEY);
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);

    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function getStoredUser(): RegisteredUser | null {
  return getStoredSession()?.user ?? null;
}

export function storeSession(session: AuthSession): void {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // La sesion sigue funcionando en memoria para la pestana actual.
  }
}

export function removeStoredSession(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // El usuario en memoria se limpia igual desde el provider.
  }
}