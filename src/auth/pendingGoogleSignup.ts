import type { GoogleUsernameRequired } from '@discordia/core';

// sessionStorage: sobrevive a un F5 en la pantalla del nombre de usuario pero no
// queda guardado al cerrar la pestaña. El signup token vence a los 15 minutos.
const KEY = 'discordia.pendingGoogleSignup';

let pendingInMemory: GoogleUsernameRequired | null = null;

export function storePendingGoogleSignup(signup: GoogleUsernameRequired): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(signup));
  } catch {
    // Sin sessionStorage el flujo sigue: solo se pierde si recarga la página.
  }
  pendingInMemory = signup;
}

export function getPendingGoogleSignup(): GoogleUsernameRequired | null {
  if (pendingInMemory) return pendingInMemory;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as GoogleUsernameRequired) : null;
  } catch {
    return null;
  }
}

export function clearPendingGoogleSignup(): void {
  pendingInMemory = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada que limpiar
  }
}
