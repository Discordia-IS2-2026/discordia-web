import type { DemoUser } from '../types/auth';

const AUTH_USER_ID_KEY = 'discordia.demo-auth.user-id';
const LEGACY_AUTH_TOKEN_KEY = 'discordia.auth.token';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidDemoUserId(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export function getStoredUser(): DemoUser | null {
  try {
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
    const storedUserId = localStorage.getItem(AUTH_USER_ID_KEY);

    if (!storedUserId || !isValidDemoUserId(storedUserId)) {
      localStorage.removeItem(AUTH_USER_ID_KEY);
      return null;
    }

    return { id: storedUserId };
  } catch {
    return null;
  }
}

export function storeUser(user: DemoUser): void {
  try {
    localStorage.setItem(AUTH_USER_ID_KEY, user.id);
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  } catch {
    // Authentication still works for the current session if storage is unavailable.
  }
}

export function removeStoredUser(): void {
  try {
    localStorage.removeItem(AUTH_USER_ID_KEY);
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  } catch {
    // The in-memory user is still cleared by the provider.
  }
}
