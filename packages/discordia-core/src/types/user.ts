/** Perfil publico de otro usuario (GET /users?ids=...). No incluye email. */
export interface PublicUser {
  id: string;
  name: string;
  avatar_url: string | null;
  /**
   * Estado personalizado (hasta 64 caracteres) que el usuario eligio mostrar
   * junto a su nombre. `null`/ausente cuando no configuro uno (CA2).
   */
  custom_status?: string | null;
  /** Emoji opcional que acompana al estado (hasta 32 caracteres). */
  custom_status_emoji?: string | null;
  /**
   * Cuenta de servicio (bot de musica). El composer ofrece los comandos del bot
   * cuando esta entre los miembros. Ausente contra un discordia-users viejo.
   */
  is_bot?: boolean;
}

/** Perfil publico individual (GET /users/{userId}). No incluye email ni rol. */
export interface PublicUserProfile extends PublicUser {
  bio: string | null;
}
