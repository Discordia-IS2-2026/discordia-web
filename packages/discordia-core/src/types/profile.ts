import type { RegisteredUser } from './auth';

export interface UserProfile extends RegisteredUser {
  bio: string | null;
  avatar_url: string | null;
  /** Estado personalizado (hasta 64 caracteres) o `null` si no hay uno. */
  custom_status?: string | null;
  /** Emoji opcional que acompana al estado. */
  custom_status_emoji?: string | null;
  /** Solo en el perfil propio (GET/PUT /users/me): si tiene la verificación en dos pasos activa. */
  two_factor_enabled?: boolean;
}

export interface UpdateProfileInput {
  name: string;
  bio: string | null;
  avatar_url: string | null;
  /** `null` (o vacio) elimina el estado personalizado (CA3). */
  custom_status: string | null;
  /** Emoji elegido para el estado; `null` lo quita. */
  custom_status_emoji: string | null;
}
