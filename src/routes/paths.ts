/** Seguridad de la cuenta (2FA, códigos de recuperación). */
export const ACCOUNT_SECURITY_PATH = '/settings/security';
/** Tema de la interfaz (temas predefinidos y personalizado). */
export const APPEARANCE_PATH = '/settings/appearance';
export const SOUNDS_PATH = '/settings/sounds';

export const LOGIN_PATH = '/login';
export const REGISTER_PATH = '/register';
/** Inicio con sesión iniciada: los mensajes directos (vista de Amigos), como Discord. */
export const HOME_PATH = '/messages';
/**
 * Destino de todos los caminos de login. No es una pantalla: retoma la invitación
 * pendiente (returnAfterLogin) o lleva a HOME_PATH. También atiende la URL vieja
 * de Explorar.
 */
export const POST_LOGIN_PATH = '/app';

/**
 * Retorno de Mercado Pago (back_url de billing). Las tres consultan el estado
 * real a billing: la ruta solo cambia el texto mientras se verifica.
 */
export const PREMIUM_RETURN_PATHS = {
  success: '/premium/success',
  failure: '/premium/failure',
  pending: '/premium/pending',
} as const;
export type PremiumReturnKind = keyof typeof PREMIUM_RETURN_PATHS;
