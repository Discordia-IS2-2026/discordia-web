import { useOutletContext } from 'react-router-dom';

import type { ServerSummary } from '../types/server';

export interface AppShellContextValue {
  servers: ServerSummary[];
  isServersLoading: boolean;
  serversError: string | null;
  openCreateServer: () => void;
  reloadServers: () => void;
}

export function useAppShell() {
  return useOutletContext<AppShellContextValue>();
}
