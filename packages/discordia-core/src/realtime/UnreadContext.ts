import { createContext } from 'react';

import type { UnreadServer } from '../types/readState';

export interface UnreadContextValue {
  /** false para el canal abierto: nunca se muestra como sin leer. */
  isChannelUnread: (channelId: string) => boolean;
  /** Servidores con al menos un canal sin leer. */
  unreadServerIds: ReadonlySet<string>;
  /** Canales sin leer agrupados por servidor, del más reciente al más viejo. */
  unreadByServer: UnreadServer[];
  /** Ack optimista. lastMessageId: messageId (timeuuid) del último mensaje visto. */
  markChannelRead: (channelId: string, lastMessageId: string) => void;
  /** Ack-all optimista. Rechaza si el servidor no lo confirma. */
  markAllRead: () => Promise<void>;
  /** Canal abierto en pantalla (o null): la vista lo marca leída ella misma. */
  setActiveChannel: (channelId: string | null) => void;
}

const noop = () => undefined;

/** Sin provider (tests, pantallas fuera del shell): sin indicadores, nada que falle. */
export const UnreadContext = createContext<UnreadContextValue>({
  isChannelUnread: () => false,
  unreadServerIds: new Set(),
  unreadByServer: [],
  markChannelRead: noop,
  markAllRead: async () => undefined,
  setActiveChannel: noop,
});
