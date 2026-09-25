/** Perfil publico de otro usuario (GET /users?ids=...). No incluye email. */
export interface PublicUser {
  id: string;
  name: string;
  avatar_url: string | null;
}
