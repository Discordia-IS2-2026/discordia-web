import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';
import type { PresenceChangedEvent, PresenceSubscribeAck } from '../types/presence';
import { PresenceContext, type PresenceContextValue } from './PresenceContext';
import { initialUserPresence, userPresenceReducer } from './presenceReducer';

/** Path del Socket.IO de discordia-presence. El gateway lo rutea por path. */
export const PRESENCE_SOCKET_PATH = '/presence-socket';

// Por debajo del tope del servidor (500): la lista de miembros puede tener muchas páginas.
const SUBSCRIBE_CHUNK = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export interface PresenceProviderProps {
  children: ReactNode;
  /** Inyectable para tests. Por defecto es el `io` real de socket.io-client. */
  createSocket?: typeof io;
}

/**
 * CA1: mantiene UNA conexión de presencia por sesión. Conectarse ya marca al usuario
 * "en línea" para los demás, aunque no tenga abierta ninguna lista de miembros; por eso
 * el provider va en la raíz de la app y no dentro de cada pantalla.
 *
 * Quien necesita ver el estado de otros llama a `useUserPresence(ids)`: el provider lleva
 * la cuenta de qué ids mira cada componente (conteo de referencias) y suscribe solo esos.
 *
 * Reconexión: las rooms se pierden al reconectar, así que en CADA `connect` se vuelve a
 * suscribir todo lo que se mira. El ack trae el snapshot que repara lo perdido.
 */
export function PresenceProvider({ children, createSocket = io }: PresenceProviderProps) {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const [presence, dispatch] = useReducer(userPresenceReducer, initialUserPresence);
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  // Ids que algún componente mira -> cuántos componentes los miran.
  // Se conserva al recrear el socket (renovación de token): el nuevo connect re-suscribe todo.
  const watchedRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (!userId || !accessToken) {
      watchedRef.current.clear();
      dispatch({ type: 'reset' });
      return;
    }
    const config = getDiscordiaConfig();

    // Mismo criterio que voz: el gateway autentica el upgrade leyendo ?token=, y
    // discordia-presence vuelve a verificar el JWT desde `auth`.
    const socket: Socket = createSocket(config.presenceSocketUrl, {
      path: PRESENCE_SOCKET_PATH,
      auth: { token: accessToken },
      query: { token: accessToken },
      transports: ['websocket'],
      ...config.socketOptions,
    });
    socketRef.current = socket;

    const onConnect = () => {
      setIsConnected(true);
      subscribeAll(socket, [...watchedRef.current.keys()], dispatch);
    };
    const onDisconnect = () => setIsConnected(false);
    const onChanged = (event: PresenceChangedEvent) => dispatch({ type: 'changed', event });

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('presence:changed', onChanged);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('presence:changed', onChanged);
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, [userId, accessToken, createSocket]);

  const watch = useCallback<PresenceContextValue['watch']>((userIds) => {
    const ids = [...new Set(userIds)].filter((id) => UUID_RE.test(id));
    const added: string[] = [];
    for (const id of ids) {
      const count = watchedRef.current.get(id) ?? 0;
      watchedRef.current.set(id, count + 1);
      if (count === 0) added.push(id);
    }
    // Si todavía no hay conexión, el próximo `connect` suscribe todo lo que se mira.
    const socket = socketRef.current;
    if (socket?.connected && added.length > 0) subscribeAll(socket, added, dispatch);

    return () => {
      const removed: string[] = [];
      for (const id of ids) {
        const count = (watchedRef.current.get(id) ?? 0) - 1;
        if (count > 0) {
          watchedRef.current.set(id, count);
        } else {
          watchedRef.current.delete(id);
          removed.push(id);
        }
      }
      if (removed.length === 0) return;
      socketRef.current?.emit('presence:unsubscribe', { userIds: removed });
      dispatch({ type: 'forget', userIds: removed });
    };
  }, []);

  const value = useMemo<PresenceContextValue>(
    () => ({ presence, isConnected, watch }),
    [presence, isConnected, watch],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

function subscribeAll(
  socket: Socket,
  userIds: string[],
  dispatch: (action: { type: 'snapshot'; ack: PresenceSubscribeAck }) => void,
) {
  for (const part of chunks(userIds, SUBSCRIBE_CHUNK)) {
    socket.emit('presence:subscribe', { userIds: part }, (ack: PresenceSubscribeAck | { error: string }) => {
      if ('error' in ack) return; // payload inválido o presencia no disponible: se reintenta en el próximo connect
      dispatch({ type: 'snapshot', ack });
    });
  }
}
