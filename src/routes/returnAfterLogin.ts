/**
 * Volver a una invitación después de iniciar sesión.
 *
 * Si alguien sin sesión abre un link de invitación (a un servidor o de amistad),
 * ProtectedRoute lo manda a /login. Todos los caminos de login (email, 2FA,
 * Google, registro, elegir nombre) terminan en /app, así que en vez de tocar cada
 * uno: ProtectedRoute guarda la invitación acá y /app (AppPage) la retoma una vez.
 *
 * Solo se recuerdan invitaciones: volver a cualquier ruta podría dejar a otra
 * cuenta, que inicia sesión en la misma pestaña, en un lugar ajeno. Vive en
 * sessionStorage (por pestaña); si el almacenamiento falla, simplemente no vuelve.
 */
const KEY = 'discordia:returnAfterLogin';
const INVITE_PATH = /^\/(invite|friend-invite)\/[^/?#]+$/;

export function rememberInviteForLogin(pathname: string): void {
  if (!INVITE_PATH.test(pathname)) return;
  try {
    sessionStorage.setItem(KEY, pathname);
  } catch {
    // Sin almacenamiento: después del login queda en /app.
  }
}

/** La invitación pendiente, o null. No la borra: eso es forgetInviteAfterLogin. */
export function pendingInviteAfterLogin(): string | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return value && INVITE_PATH.test(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Separado de leer porque React (StrictMode) puede llamar dos veces al
 * inicializador de useState: si leer también borrara, la segunda vez no estaría.
 */
export function forgetInviteAfterLogin(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nada que borrar.
  }
}
