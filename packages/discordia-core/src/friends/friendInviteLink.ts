/** Ruta de la web que abre un link de invitación de amistad. */
export const FRIEND_INVITE_PATH = '/friend-invite';

/** URL para compartir: `{origen de la web}/friend-invite/{code}`. */
export function friendInviteUrl(webOrigin: string, code: string): string {
  return `${webOrigin.replace(/\/+$/, '')}${FRIEND_INVITE_PATH}/${encodeURIComponent(code)}`;
}

/**
 * Saca el código de lo que pegó el usuario: el link entero (de cualquier origen,
 * con o sin barra final, query o hash) o el código suelto. null si no parece un
 * código (los de discordia-users son base64url de 22 caracteres).
 */
export function friendInviteCodeFrom(input: string): string | null {
  const text = input.trim();
  const match = /\/friend-invite\/([^/?#\s]+)/.exec(text);
  let candidate = match ? match[1] : text;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9_-]{8,64}$/.test(candidate) ? candidate : null;
}
