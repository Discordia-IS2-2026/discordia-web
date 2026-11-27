// Detección de plataforma para la PWA (instalar Discordia en la pantalla de inicio).

/** Evento `beforeinstallprompt` (Chrome, Edge y Android); TypeScript no lo trae. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Cuándo se cerró el cartel por última vez: no se vuelve a mostrar en este navegador. */
export const INSTALL_HINT_DISMISSED_KEY = 'discordia.pwa.installHintDismissed';

/**
 * iPhone, iPad o iPod. Desde iPadOS 13 el iPad se presenta como Mac: se lo
 * distingue porque tiene pantalla táctil.
 */
export function isIOS(nav: Navigator = navigator): boolean {
  if (/iPad|iPhone|iPod/.test(nav.userAgent)) return true;
  return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
}

/**
 * Celular o tablet (iOS o Android). En la PC el cartel de instalar no se muestra:
 * ahí Discordia se usa en una pestaña y Chrome ya ofrece instalar desde la barra.
 */
export function isMobileDevice(nav: Navigator = navigator): boolean {
  if (isIOS(nav)) return true;
  const hints = (nav as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (hints?.mobile) return true;
  return /Android/i.test(nav.userAgent);
}

/** La app ya se abre instalada (desde el ícono del inicio), no en una pestaña. */
export function isStandalone(win: Window = window): boolean {
  const iosStandalone = (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const displayStandalone =
    typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches;
  return iosStandalone || displayStandalone;
}

export function wasInstallHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_HINT_DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}

export function rememberInstallHintDismissed(): void {
  try {
    window.localStorage.setItem(INSTALL_HINT_DISMISSED_KEY, new Date().toISOString());
  } catch {
    // Sin storage el cartel vuelve a aparecer la próxima vez: no rompe nada.
  }
}
