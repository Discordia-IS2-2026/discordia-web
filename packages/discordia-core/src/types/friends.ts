import type { PublicUser } from './user';

/**
 * Relación con otro usuario, vista por el usuario actual (US Amigos):
 * - none: nada (o se rechazó, canceló o eliminó);
 * - outgoing: le mandé una solicitud y no respondió;
 * - incoming: me mandó una solicitud y no respondí;
 * - friends: somos amigos.
 */
export type FriendRelationship = 'none' | 'outgoing' | 'incoming' | 'friends';

/** Una fila de GET /users/me/friends. `since`: aceptada (friends) o enviada (pendientes). */
export interface FriendEntry {
  user: PublicUser;
  since: string;
}

/** GET /users/me/friends: las tres listas, ordenadas por nombre. */
export interface FriendsList {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

/** POST /users/me/friends/requests (y accept): outgoing = pendiente; friends = aceptada. */
export interface FriendRequestResult {
  user: PublicUser;
  status: 'outgoing' | 'friends';
}

/** A quién mandarle la solicitud: por nombre exacto (formulario) o por id (botones). */
export type FriendRequestTarget = { username: string } | { userId: string };

/**
 * `friend.updated` del socket de notificaciones. Es un aviso: la lista se vuelve a
 * pedir. `userId` es el otro usuario, desde el punto de vista de quien lo recibe.
 */
export interface FriendUpdatedEvent {
  kind: 'request_received' | 'request_sent' | 'request_accepted' | 'removed';
  userId: string;
  at: string;
}

/** POST /users/me/friends/invites: mi link activo (vence a los 7 días). */
export interface FriendInvite {
  code: string;
  expires_at: string;
}

/**
 * GET /users/friend-invites/{code}: quién invita y mi relación con esa persona;
 * `self` si es mi propio link.
 */
export interface FriendInvitePreview {
  inviter: PublicUser;
  expires_at: string;
  status: FriendRelationship | 'self';
}
