import { useOutletContext } from 'react-router-dom';

import type { Server } from '../types/server';

export interface AppShellContextValue {
  servers: Server[];
  openCreateServer: () => void;
}

export function useAppShell() {
  return useOutletContext<AppShellContextValue>();
}
