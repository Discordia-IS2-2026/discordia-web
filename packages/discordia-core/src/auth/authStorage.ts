import { getDiscordiaConfig } from '../config';

import type { AuthSession, RegisteredUser } from '../types/auth';

export const AUTH_SESSION_KEY = 'discordia.auth.session';
const LEGACY_DEMO_USER_ID_KEY = 'discordia.demo-auth.user-id';
const LEGACY_AUTH_TOKEN_KEY = 'discordia.auth.token';

export function getStoredSession(): AuthSession | null {
  const storage = getDiscordiaConfig().storage;

  try {
    storage.removeItem(LEGACY_DEMO_USER_ID_KEY);
    storage.removeItem(LEGACY_AUTH_TOKEN_KEY);

    const raw = storage.getItem(AUTH_SESSION_KEY);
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
    getDiscordiaConfig().storage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // La sesion sigue funcionando en memoria para la instancia actual.
  }
}

export function removeStoredSession(): void {
  try {
    getDiscordiaConfig().storage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // El usuario en memoria se limpia igual desde el provider.
  }
}