import { useContext, useMemo } from 'react';
import { useParams } from 'react-router-dom';

import { getCachedEmoji, useServerEmojiLists } from '@discordia/core';
import type { ServerEmojiList, ServerSummary } from '@discordia/core';

import { ServerDirectoryContext } from '../../state/ServerDirectoryContext';
import { usePremium } from './PremiumContext';

/** Emoji personalizado de un servidor (estático o animado/GIF), listo para el selector. */
export interface CustomEmoji {
  id: string;
  /** Se busca y se muestra como `:name:`; viaja como `<:name:id>` o `<a:name:id>`. */
  name: string;
  serverId: string;
  serverName: string;
  animated: boolean;
  url: string;
}

/** Lo que el picker necesita para mostrar la pestaña de emojis de servidores. */
export interface CustomEmojiPickerOptions {
  emojis: CustomEmoji[];
  /** Servidor donde se va a usar el emoji (null en mensajes directos). */
  currentServerId: string | null;
  isPremium: boolean;
  /** Tocar un emoji bloqueado abre el modal premium. */
  onLocked: () => void;
  /** Lista del servidor actual (capacidad y si el usuario puede gestionar), si ya cargó. */
  currentList?: ServerEmojiList;
}

/**
 * Emojis de los servidores del usuario para el selector, en el orden de la
 * barra lateral. El servidor actual va primero: es el que se usa sin Premium.
 */
export function toCustomEmojis(
  lists: readonly ServerEmojiList[],
  servers: readonly Pick<ServerSummary, 'id' | 'name'>[],
  currentServerId: string | null = null,
): CustomEmoji[] {
  const names = new Map(servers.map((server) => [server.id, server.name]));
  const ordered = [...lists]
    .filter((list) => names.has(list.serverId))
    .sort(
      (a, b) => Number(b.serverId === currentServerId) - Number(a.serverId === currentServerId),
    );
  return ordered.flatMap((list) =>
    list.emojis
      .filter((emoji) => getCachedEmoji(emoji.id)?.available !== false)
      .map((emoji) => ({
        id: emoji.id,
        name: emoji.name,
        serverId: list.serverId,
        serverName: names.get(list.serverId) ?? 'Servidor',
        animated: emoji.animated,
        url: emoji.url,
      })),
  );
}

/**
 * Los emojis del servidor actual (estáticos o animados) los usa cualquier
 * miembro. Los de otros servidores (o cualquiera en un DM) piden Premium.
 * Es UX: Messaging valida actividad y pertenencia al origen, y consulta Billing
 * para nuevos usos externos. Mostrar una imagen no autoriza su utilización.
 */
export function isCustomEmojiLocked(
  emoji: Pick<CustomEmoji, 'serverId'>,
  currentServerId: string | null,
  isPremium: boolean,
): boolean {
  if (isPremium) return false;
  return emoji.serverId !== currentServerId;
}

/** Opciones del picker para el composer y las reacciones. */
export function useCustomEmojiPicker(): CustomEmojiPickerOptions {
  const servers = useContext(ServerDirectoryContext);
  const { serverId } = useParams();
  const { isPremium, openPremium } = usePremium();
  const serverIds = useMemo(() => servers.map((server) => server.id), [servers]);
  const lists = useServerEmojiLists(serverIds);
  const currentServerId = serverId ?? null;
  const emojis = useMemo(
    () => toCustomEmojis(lists, servers, currentServerId),
    [lists, servers, currentServerId],
  );
  const currentList = lists.find((list) => list.serverId === currentServerId);
  return { emojis, currentServerId, isPremium, onLocked: openPremium, currentList };
}
