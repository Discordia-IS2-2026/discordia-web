import { useState } from 'react';

import { useAuth } from '@discordia/core';
import { unsubscribeThisBrowser } from '../hooks/usePushNotifications';

/** Botón de cerrar sesión del panel de usuario (servidores y DMs). */
export function LogoutButton() {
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
      className="logout-button"
      disabled={isLoggingOut}
      onClick={() => void handleLogout()}
      title="Cerrar sesión"
      type="button"
    >
      <svg
        aria-hidden="true"
        fill="none"
        height="18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width="18"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" x2="9" y1="12" y2="12" />
      </svg>
      <span className="visually-hidden">Cerrar sesión</span>
    </button>
  );
}
