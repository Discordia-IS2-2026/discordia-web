import { useState } from 'react';

import { useAuth } from '@discordia/core';

import { unsubscribeThisBrowser } from '../hooks/usePushNotifications';
import { IconButton } from '../ui/IconButton';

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
    <IconButton
      className={className}
      disabled={isLoggingOut}
      icon="logout"
      iconSize={18}
      label="Cerrar sesión"
      onClick={() => void handleLogout()}
    />
  );
}
