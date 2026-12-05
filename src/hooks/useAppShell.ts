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
  reloadServers: () => Promise<void>;
  /**
   * Dónde estaba el usuario antes de entrar a Ajustes de la cuenta (la X y Esc
   * vuelven ahí). Sin valor si entró directo por URL.
   */
  accountSettingsReturnPath?: string;
}

export function useAppShell() {
  return useOutletContext<AppShellContextValue>();
}
