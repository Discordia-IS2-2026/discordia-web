/** Perfil publico de otro usuario (GET /users?ids=...). No incluye email. */
export interface PublicUser {
  id: string;
  name: string;
  avatar_url: string | null;
}

/** Perfil publico individual (GET /users/{userId}). No incluye email ni rol. */
export interface PublicUserProfile extends PublicUser {
  bio: string | null;
}
