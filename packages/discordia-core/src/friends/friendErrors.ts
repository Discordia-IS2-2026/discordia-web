import { ApiError } from '../api/client';

/**
 * Mensaje para mostrar ante un error de la API de amigos. Se decide por el `code`
 * estable que manda discordia-users (no por el texto); lo que no se reconoce cae
 * en el mensaje genérico, nunca en el texto crudo de la API.
 */
export function friendErrorMessage(
  error: unknown,
  fallback = 'No se pudo completar la acción.',
): string {
  if (!(error instanceof ApiError)) return fallback;
  const code = typeof error.body?.code === 'string' ? error.body.code : null;
  switch (code) {
    case 'user_not_found':
      return 'No encontramos a nadie con ese nombre de usuario. Revisá que esté bien escrito.';
    case 'cannot_friend_self':
      return 'No podés agregarte a vos mismo.';
    case 'cannot_friend_bot':
      return 'Los bots no se pueden agregar como amigos.';
    case 'already_friends':
      return 'Ya son amigos.';
    case 'friend_request_blocked':
      return 'No podés enviarle una solicitud de amistad a este usuario.';
    case 'friend_request_not_found':
      return 'Esa solicitud ya no está disponible.';
    case 'too_many_pending_requests':
      return 'Tenés demasiadas solicitudes sin responder. Cancelá alguna o esperá a que respondan.';
    case 'friend_invite_not_found':
      return 'Este link de invitación no es válido, venció o fue revocado.';
    case 'block_check_unavailable':
      return 'No pudimos enviar la solicitud ahora. Probá de nuevo en unos segundos.';
  }
  if (error.status === 400) return 'Escribí un nombre de usuario válido.';
  if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.';
  return fallback;
}
