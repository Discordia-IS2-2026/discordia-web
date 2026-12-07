// Ajustes del viewport en iPhone/iPad para que Discordia se comporte como una app.
//
// - Zoom con dos dedos: iOS ignora `user-scalable=no` desde iOS 10, así que se
//   cancelan sus eventos de gesto (solo existen en Safari/WebKit).
// - Teclado: iOS no achica la página al abrirlo; corre el documento para arriba
//   y, al cerrarlo, a veces lo deja corrido (la app queda cortada arriba). Se
//   publica el alto visible en `--app-height` (lo usa el AppShell) y se vuelve
//   el documento a su lugar.
import { isIOS } from './installPlatform';

const APP_HEIGHT_VAR = '--app-height';

/** Alto realmente visible (sin el teclado) en `--app-height`, y el documento sin correr. */
export function syncAppHeight(win: Window = window): void {
  const viewport = win.visualViewport;
  if (!viewport) return;
  win.document.documentElement.style.setProperty(
    APP_HEIGHT_VAR,
    `${Math.round(viewport.height)}px`,
  );
  // Con la app abierta (AppShell) el documento nunca scrollea: si iOS lo corrió, vuelve.
  // La landing y el login sí scrollean, ahí no se toca.
  const inAppShell = win.document.querySelector('[data-app-shell]') !== null;
  if (inAppShell && (win.scrollY !== 0 || win.scrollX !== 0)) win.scrollTo(0, 0);
}

/**
 * Instala los ajustes una sola vez, al arrancar la app. En la PC y en Android
 * no hace nada: ahí alcanza con el meta viewport (`interactive-widget`).
 * Devuelve la función para desinstalarlos (tests).
 */
export function installMobileViewportFixes(win: Window = window): () => void {
  if (!isIOS(win.navigator)) return () => {};

  const preventGesture = (event: Event) => event.preventDefault();
  const onViewportChange = () => syncAppHeight(win);
  // Al cerrar el teclado (sale el foco de un campo), iOS puede dejar la página corrida.
  const onFocusOut = () => win.setTimeout(onViewportChange, 50);

  const gestures = ['gesturestart', 'gesturechange', 'gestureend'] as const;
  gestures.forEach((name) => win.document.addEventListener(name, preventGesture));
  win.visualViewport?.addEventListener('resize', onViewportChange);
  win.visualViewport?.addEventListener('scroll', onViewportChange);
  win.document.addEventListener('focusout', onFocusOut);
  syncAppHeight(win);

  return () => {
    gestures.forEach((name) => win.document.removeEventListener(name, preventGesture));
    win.visualViewport?.removeEventListener('resize', onViewportChange);
    win.visualViewport?.removeEventListener('scroll', onViewportChange);
    win.document.removeEventListener('focusout', onFocusOut);
    win.document.documentElement.style.removeProperty(APP_HEIGHT_VAR);
  };
}
