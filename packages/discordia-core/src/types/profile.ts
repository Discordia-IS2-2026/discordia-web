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
  /**
   * Solo en el perfil propio: si la cuenta tiene contraseña de Discordia. `false` en las
   * cuentas solo de Google, que delegan el segundo factor en Google (no usan el 2FA de
   * Discordia). Opcional: un backend sin el campo se trata como `true`.
   */
  has_password?: boolean;
  /** Solo en el perfil propio: tema del cliente guardado en la cuenta. */
  appearance?: Appearance;
  /** Solo en el perfil propio: tono de llamada y sonido de mensaje (ver sounds/catalog.ts). */
  sounds?: SoundPreferences;
}

/** Sonidos elegidos, guardados en la cuenta (PUT /users/me/sounds). */
export interface SoundPreferences {
  /** Id de CALL_RINGTONES. */
  call_ringtone: string;
  /** Segundo de la canción desde el que suena el tono. */
  call_ringtone_start: number;
  /** Id de MESSAGE_SOUNDS. */
  message_sound: string;
}

/** Temas predefinidos del cliente, más `custom` (acento y fondo elegidos). */
export type ThemeId =
  | 'default'
  | 'crimson'
  | 'pastel-pink'
  | 'synthwave'
  | 'fire'
  | 'neon'
  | 'frutiger-aero'
  | 'spooky'
  | 'christmas'
  | 'custom';

export interface Appearance {
  theme: ThemeId;
  /** Colores del tema personalizado (`#rrggbb`); se conservan al elegir otro tema. */
  custom_accent: string | null;
  custom_background: string | null;
}

export interface UpdateAppearanceInput {
  theme: ThemeId;
  /** Obligatorios con `theme: 'custom'`. */
  custom_accent?: string;
  custom_background?: string;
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
