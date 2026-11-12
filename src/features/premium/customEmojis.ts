import { useContext, useMemo } from 'react';
import { useParams } from 'react-router-dom';

import type { ServerSummary } from '@discordia/core';

import { ServerDirectoryContext } from '../../state/ServerDirectoryContext';
import { usePremium } from './PremiumContext';

/** Emoji personalizado de un servidor (estático o animado/GIF). */
export interface CustomEmoji {
  id: string;
  /** Se inserta como `:name:`. */
  name: string;
  serverId: string;
  serverName: string;
  animated: boolean;
  /** Imagen real cuando exista el backend; mientras, el mock muestra `preview`. */
  url: string | null;
  preview: string;
}

/** Lo que el picker necesita para mostrar la pestaña de emojis de servidores. */
export interface CustomEmojiPickerOptions {
  emojis: CustomEmoji[];
  /** Servidor donde se va a usar el emoji (null en mensajes directos). */
  currentServerId: string | null;
  isPremium: boolean;
  /** Tocar un emoji bloqueado abre el modal premium. */
  onLocked: () => void;
}

// TODO(backend): ningún servicio guarda emojis personalizados todavía (media ya
// acepta purpose "emoji" con PNG/WebP/GIF de hasta 5 MB). Mientras, cada
// servidor del usuario "tiene" algunos emojis de mentira para probar la UI.
const MOCK_EMOJIS: Pick<CustomEmoji, 'name' | 'preview' | 'animated'>[] = [
  { name: 'party_blob', preview: '🥳', animated: true },
  { name: 'gg', preview: '🎮', animated: false },
  { name: 'fire_dance', preview: '🔥', animated: true },
  { name: 'cat_wave', preview: '🐱', animated: false },
  { name: 'rocket_go', preview: '🚀', animated: true },
  { name: 'pog', preview: '😮', animated: false },
];

export function mockCustomEmojis(servers: ServerSummary[]): CustomEmoji[] {
  return servers.flatMap((server, serverIndex) =>
    [0, 1, 2].map((offset) => {
      const base = MOCK_EMOJIS[(serverIndex * 2 + offset) % MOCK_EMOJIS.length];
      return {
        ...base,
        id: `${server.id}:${base.name}`,
        serverId: server.id,
        serverName: server.name,
        url: null,
      };
    }),
  );
}

/**
 * Sin Premium solo se pueden usar los emojis estáticos del servidor actual.
 * Los animados y los de otros servidores (o cualquiera en un DM) piden Premium.
 * Es UX: messaging y servers tienen que validar lo mismo al recibir el mensaje
 * o la reacción.
 */
export function isCustomEmojiLocked(
  emoji: Pick<CustomEmoji, 'animated' | 'serverId'>,
  currentServerId: string | null,
  isPremium: boolean,
): boolean {
  if (isPremium) return false;
  return emoji.animated || emoji.serverId !== currentServerId;
}

/** Opciones del picker para el composer y las reacciones. */
export function useCustomEmojiPicker(): CustomEmojiPickerOptions {
  const servers = useContext(ServerDirectoryContext);
  const { serverId } = useParams();
  const { isPremium, openPremium } = usePremium();
  const emojis = useMemo(() => mockCustomEmojis(servers), [servers]);
  return { emojis, currentServerId: serverId ?? null, isPremium, onLocked: openPremium };
}
