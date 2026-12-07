import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { accountSettingsSection } from '../../routes/paths';

/**
 * La última ruta fuera de Ajustes de la cuenta (con su query): a donde vuelven su X
 * y Esc. undefined si se entró directo por URL (o por una vuelta externa: Spotify,
 * Mercado Pago), que recarga la app. Se actualiza durante el render, no en un efecto,
 * para que ya esté lista en el primer render de ajustes.
 */
export function useAccountSettingsReturnPath(): string | undefined {
  const location = useLocation();
  const currentPath = `${location.pathname}${location.search}`;
  const inAccountSettings = accountSettingsSection(location.pathname) !== null;
  const [returnPath, setReturnPath] = useState<string>();
  if (!inAccountSettings && returnPath !== currentPath) setReturnPath(currentPath);
  return inAccountSettings ? returnPath : currentPath;
}
