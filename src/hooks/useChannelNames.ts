import { useEffect, useState } from 'react';

import { serversApi } from '@discordia/core';
import type { Channel } from '@discordia/core';

/**
 * Nombres de canales por id: los ya cargados (`channels`, los del servidor
 * abierto) y, para los demás, un listChannels por servidor que haga falta.
 * Devuelve undefined mientras un nombre no llegó (o si falló el pedido): el
 * caller muestra un genérico.
 */
export function useChannelNames(
  channels: readonly Channel[],
  wanted: ReadonlyArray<{ serverId: string; channelId: string }>,
): (channelId: string) => string | undefined {
  const [loadedNames, setLoadedNames] = useState<Record<string, string>>({});

  const knownNames: Record<string, string> = { ...loadedNames };
  for (const channel of channels) knownNames[channel.id] = channel.name;

  // Uno por servidor con algún canal sin nombre.
  const missingServerIds = [
    ...new Set(
      wanted.filter(({ channelId }) => !(channelId in knownNames)).map(({ serverId }) => serverId),
    ),
  ].join(',');

  useEffect(() => {
    if (!missingServerIds) return;
    const controller = new AbortController();
    for (const serverId of missingServerIds.split(',')) {
      serversApi
        .listChannels(serverId, controller.signal)
        .then((loaded) =>
          setLoadedNames((current) => {
            const next = { ...current };
            for (const channel of loaded) next[channel.id] = channel.name;
            return next;
          }),
        )
        .catch(() => {
          // Sin el nombre se muestra un genérico: el link sigue funcionando.
        });
    }
    return () => controller.abort();
  }, [missingServerIds]);

  return (channelId) => knownNames[channelId];
}
