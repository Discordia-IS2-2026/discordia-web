import { useOutletContext } from 'react-router-dom';

import type { Category, Channel, ServerSummary } from '@discordia/core';

export interface AppShellContextValue {
  servers: ServerSummary[];
  channels: Channel[];
  /** Categorías del servidor abierto, en el mismo snapshot que `channels`. */
  categories?: Category[];
  hasChannelsSnapshot?: boolean;
  channelsRevision?: number;
  channelsError?: string | null;
  isChannelsRefreshing?: boolean;
  reloadChannels?: (afterDenial?: boolean) => Promise<boolean>;
  /** Confirmed history denials only; not a complete effective-permission snapshot. */
  deniedChannelIds?: string[];
  onChannelAccessDenied?: (serverId: string, channelId: string) => void;
  isServersLoading: boolean;
  serversError: string | null;
  openCreateServer: () => void;
  openJoinServer: () => void;
  reloadServers: () => Promise<void>;
}

export function useAppShell() {
  return useOutletContext<AppShellContextValue>();
}
