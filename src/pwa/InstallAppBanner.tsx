import { useEffect, useState } from 'react';

import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import {
  isIOS,
  isMobileDevice,
  isStandalone,
  rememberInstallHintDismissed,
  wasInstallHintDismissed,
} from './installPlatform';
import type { BeforeInstallPromptEvent } from './installPlatform';

type Mode = 'hidden' | 'ios' | 'prompt';

/** Ícono de "Compartir" de Safari (cuadrado con flecha hacia arriba). */
function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      className="inline-block align-[-2px]"
      fill="none"
      height="14"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="14"
    >
      <path d="M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

/**
 * Invita a instalar Discordia en la pantalla de inicio.
 *
 * - iOS: Safari no ofrece instalar solo, así que se explica el camino (Compartir →
 *   "Agregar a inicio"). Es lo que habilita las notificaciones push en iPhone.
 * - Android (Chrome, Edge, Samsung Internet): si el navegador avisa que se puede
 *   instalar (`beforeinstallprompt`), un botón abre su diálogo.
 * - En la PC no aparece nunca.
 *
 * No aparece si la app ya está instalada ni después de cerrarlo una vez.
 */
export function InstallAppBanner() {
  const [mode, setMode] = useState<Mode>(() =>
    !isStandalone() && !wasInstallHintDismissed() && isIOS() ? 'ios' : 'hidden',
  );
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // Solo en celulares: en la PC no se interrumpe con un cartel.
    if (!isMobileDevice() || isStandalone() || wasInstallHintDismissed()) return;
    const onPrompt = (event: Event) => {
      // Sin esto el navegador muestra su propia mini barra; preferimos el cartel.
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
      setMode('prompt');
    };
    const onInstalled = () => setMode('hidden');
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (mode === 'hidden') return null;

  const dismiss = () => {
    rememberInstallHintDismissed();
    setMode('hidden');
  };

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    // El evento sirve una sola vez; si lo rechazó, no insistimos.
    setInstallEvent(null);
    if (outcome === 'dismissed') rememberInstallHintDismissed();
    setMode('hidden');
  };

  return (
    <div
      aria-label="Instalar Discordia"
      className="fixed inset-x-2 top-[max(0.5rem,env(safe-area-inset-top))] z-50 mx-auto flex max-w-md animate-card-in items-start gap-3 rounded-2xl border border-white/10 bg-surface-raised p-3 shadow-2xl"
      role="region"
    >
      <img alt="" className="h-10 w-10 shrink-0 rounded-xl" src="/icons/icon-192.png" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold text-fg">Instalá Discordia</p>
        {mode === 'ios' ? (
          <p className="mt-0.5 text-fg-muted">
            Tocá <ShareIcon /> <span className="font-semibold text-fg">Compartir</span> y después{' '}
            <span className="font-semibold text-fg">Agregar a inicio</span>. Así se abre como una
            app y podés recibir notificaciones.
          </p>
        ) : (
          <>
            <p className="mt-0.5 text-fg-muted">
              Abrila desde el inicio como una app, en su propia ventana.
            </p>
            <Button className="mt-2" onClick={() => void install()} size="sm">
              Instalar
            </Button>
          </>
        )}
      </div>
      <IconButton icon="x" label="Cerrar" onClick={dismiss} variant="soft" />
    </div>
  );
}
