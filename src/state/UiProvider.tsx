import { useMemo, useReducer } from 'react';
import type { ReactNode } from 'react';

import { UiContext } from './UiContext';
import { initialUiState, uiReducer } from './uiState';

export function UiProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(uiReducer, initialUiState);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}
