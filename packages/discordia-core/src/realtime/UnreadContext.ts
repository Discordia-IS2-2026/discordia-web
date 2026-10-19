import { createContext } from 'react';

import type { UnreadDirect, UnreadServer } from '../types/readState';

export interface UnreadContextValue {
  /** false para el canal abierto: nunca se muestra como sin leer. */
  isChannelUnread: (channelId: string) => boolean;
  /** Servidores con al menos un canal sin leer. */
  unreadServerIds: ReadonlySet<string>;
  /** Canales sin leer agrupados por servidor, del más reciente al más viejo. */
  unreadByServer: UnreadServer[];
  /** Menciones sin leer de un canal (0 para el canal abierto). */
  channelMentionCount: (channelId: string) => number;
  /** Menciones sin leer de un servidor: suma de sus canales. */
  serverMentionCount: (serverId: string) => number;
  /** Menciones sin leer en total. */
  totalMentionCount: number;
  /** DMs sin leer de una conversación (0 para la abierta). */
  directUnreadCount: (conversationId: string) => number;
  /** DMs sin leer en total (sin la conversación abierta). */
  totalDirectUnreadCount: number;
  /** Conversaciones con DMs sin leer, de la más reciente a la más vieja (sin la abierta). */
  unreadDirects: UnreadDirect[];
  /** Ack optimista. lastMessageId: messageId (timeuuid) del último mensaje visto. */
  markChannelRead: (channelId: string, lastMessageId: string) => void;
  /** Ack optimista de una conversación de DM, con el messageId (timeuuid) del último mensaje. */
  markDirectRead: (conversationId: string, lastMessageId: string) => void;
  /** Ack-all optimista. Rechaza si el servidor no lo confirma. */
  markAllRead: () => Promise<void>;
  /** Canal abierto en pantalla (o null): la vista lo marca leída ella misma. */
  setActiveChannel: (channelId: string | null) => void;
  /** Conversación de DM abierta en pantalla (o null): la vista la marca leída ella misma. */
  setActiveConversation: (conversationId: string | null) => void;
}

const noop = () => undefined;

/** Sin provider (tests, pantallas fuera del shell): sin indicadores, nada que falle. */
export const UnreadContext = createContext<UnreadContextValue>({
  isChannelUnread: () => false,
  unreadServerIds: new Set(),
  unreadByServer: [],
  channelMentionCount: () => 0,
  serverMentionCount: () => 0,
  totalMentionCount: 0,
  directUnreadCount: () => 0,
  totalDirectUnreadCount: 0,
  unreadDirects: [],
  markChannelRead: noop,
  markDirectRead: noop,
  markAllRead: async () => undefined,
  setActiveChannel: noop,
  setActiveConversation: noop,
});
