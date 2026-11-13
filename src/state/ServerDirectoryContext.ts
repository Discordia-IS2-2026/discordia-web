import { createContext, useContext } from 'react';

import type { ServerSummary } from '@discordia/core';

/** Servidores del usuario, para piezas que solo necesitan nombres (voz, avisos). */
export const ServerDirectoryContext = createContext<ServerSummary[]>([]);

/** Nombre de un servidor del usuario, o null si no se conoce. */
export function useServerName(serverId: string | null): string | null {
  const servers = useContext(ServerDirectoryContext);
  return servers.find((server) => server.id === serverId)?.name ?? null;
}
