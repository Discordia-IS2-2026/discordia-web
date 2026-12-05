/** Seguridad de la cuenta (2FA, códigos de recuperación). */
export const ACCOUNT_SECURITY_PATH = '/settings/security';
/** Tema de la interfaz (temas predefinidos y personalizado). */
export const APPEARANCE_PATH = '/settings/appearance';
export const SOUNDS_PATH = '/settings/sounds';
/** Estado de la plataforma (incidentes activos), en la sección Ayuda de los ajustes. */
export const PLATFORM_STATUS_PATH = '/status';
/** Puntos (compras y canjes). */
export const POINTS_PATH = '/points';
/** Vuelta de Mercado Pago al comprar puntos (back_url de billing): no cambiar. */
export const POINTS_RETURN_PATH = '/points/return';

/**
 * Secciones de Ajustes de la cuenta, en el orden del menú. Cada una conserva su URL
 * (links, el modal de perfil y las vueltas de Spotify y Mercado Pago).
 */
export const ACCOUNT_SETTINGS_SECTIONS = [
  { id: 'security', label: 'Seguridad', path: ACCOUNT_SECURITY_PATH },
  { id: 'appearance', label: 'Apariencia', path: APPEARANCE_PATH },
  { id: 'sounds', label: 'Sonidos', path: SOUNDS_PATH },
  { id: 'points', label: 'Puntos', path: POINTS_PATH },
  { id: 'status', label: 'Estado de la plataforma', path: PLATFORM_STATUS_PATH, group: 'Ayuda' },
] as const;
export type AccountSettingsSection = (typeof ACCOUNT_SETTINGS_SECTIONS)[number]['id'];

/** La sección de Ajustes de la cuenta de una ruta, o null si no es una de ellas. */
export function accountSettingsSection(pathname: string): AccountSettingsSection | null {
  if (pathname === POINTS_RETURN_PATH) return 'points';
  return ACCOUNT_SETTINGS_SECTIONS.find((section) => section.path === pathname)?.id ?? null;
}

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
