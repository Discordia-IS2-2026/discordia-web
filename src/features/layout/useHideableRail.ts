import { useCallback, useState } from 'react';

/** Si la barra de servidores quedó oculta en este navegador. */
export const RAIL_HIDDEN_KEY = 'discordia.ui.railHidden';

const readHidden = (): boolean => {
  try {
    return window.localStorage.getItem(RAIL_HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
};

const writeHidden = (hidden: boolean): void => {
  try {
    if (hidden) window.localStorage.setItem(RAIL_HIDDEN_KEY, 'true');
    else window.localStorage.removeItem(RAIL_HIDDEN_KEY);
  } catch {
    // Sin storage la preferencia dura hasta recargar.
  }
};

export interface HideableRail {
  /** Se ofrece el botón para ocultarla o mostrarla. */
  canHide: boolean;
  /** La barra está oculta ahora (solo si `canHide`). */
  hidden: boolean;
  toggle: () => void;
}

/**
 * Barra de servidores que se puede ocultar para ganar ancho en el celular. La
 * preferencia se recuerda; donde no se puede ocultar (`enabled` en false) la
 * barra se ve siempre, aunque la preferencia diga lo contrario.
 */
export function useHideableRail(enabled: boolean): HideableRail {
  const [hiddenPreference, setHiddenPreference] = useState(readHidden);
  const toggle = useCallback(() => {
    setHiddenPreference((current) => {
      writeHidden(!current);
      return !current;
    });
  }, []);
  return { canHide: enabled, hidden: enabled && hiddenPreference, toggle };
}
