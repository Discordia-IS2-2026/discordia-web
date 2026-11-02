import { createContext, useContext } from 'react';
import type { Dispatch } from 'react';

import type { UiAction, UiState } from './uiState';

export interface UiContextValue {
  state: UiState;
  dispatch: Dispatch<UiAction>;
}

export const UiContext = createContext<UiContextValue | null>(null);

/** Estado global de la interfaz (modales, paneles). Los datos viven en sus hooks. */
export function useUi(): UiContextValue {
  const value = useContext(UiContext);
  if (!value) throw new Error('useUi debe usarse dentro de <UiProvider>.');
  return value;
}

/** Abre el perfil propio; fuera del shell (tests de páginas sueltas) no hace nada. */
export function useOpenMyProfile(): () => void {
  const value = useContext(UiContext);
  return () => value?.dispatch({ type: 'open', modal: { type: 'myProfile' } });
}
