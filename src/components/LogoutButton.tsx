import { useState } from 'react';

import { useAuth } from '@discordia/core';

import { unsubscribeThisBrowser } from '../hooks/usePushNotifications';
import { Icon } from '../ui/Icon';

/** Cerrar sesión (panel de usuario y perfil). */
export function LogoutButton({ className }: { className?: string }) {
  const { logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Antes de cerrar sesión (el DELETE necesita el token): este navegador deja de
  // recibir push de esta cuenta. Best effort: si falla o tarda, el logout sigue.
  async function handleLogout() {
    setIsLoggingOut(true);
    await unsubscribeThisBrowser();
    logout();
  }

  return (
    <button
      className={
        className ??
        'group inline-flex items-center gap-2 rounded-xl border border-danger-500/30 bg-danger-500/10 px-4 py-2.5 text-sm font-bold text-danger-300 transition-all hover:border-danger-500/60 hover:bg-danger-500 hover:text-white hover:shadow-lg hover:shadow-danger-500/30 disabled:cursor-not-allowed disabled:opacity-60'
      }
      disabled={isLoggingOut}
      onClick={() => void handleLogout()}
      type="button"
    >
      <Icon className="transition-transform group-hover:translate-x-0.5" name="logout" size={16} />
      {isLoggingOut ? 'Cerrando…' : 'Cerrar sesión'}
    </button>
  );
}
