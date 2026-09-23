import { useOutletContext } from 'react-router-dom';

import type { Channel, ServerSummary } from '../types/server';

export interface AppShellContextValue {
  servers: ServerSummary[];
  channels: Channel[];
  isServersLoading: boolean;
  serversError: string | null;
  openCreateServer: () => void;
  openJoinServer: () => void;
  reloadServers: () => Promise<void>;
}

export function useAppShell() {
  return useOutletContext<AppShellContextValue>();
}
