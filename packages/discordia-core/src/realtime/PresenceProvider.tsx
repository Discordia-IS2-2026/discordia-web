import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { getStoredSession } from '../auth/authStorage';
import { useAuth } from '../auth/useAuth';
import { getDiscordiaConfig } from '../config';
import type {
  PresenceActivityChangedEvent,
  PresenceChangedEvent,
  PresenceChoice,
  PresenceSubscribeAck,
} from '../types/presence';
import { PresenceContext, type PresenceContextValue } from './PresenceContext';
import { initialUserActivity, userActivityReducer } from './activityReducer';
import { initialUserPresence, userPresenceReducer } from './presenceReducer';

/** Path del Socket.IO de discordia-presence. El gateway lo rutea por path. */
export const PRESENCE_SOCKET_PATH = '/presence-socket';

// Por debajo del tope del servidor (500): la lista de miembros puede tener muchas páginas.
const SUBSCRIBE_CHUNK = 200;
// Heartbeat de actividad: el umbral de ausencia del servidor es de minutos, así que con
// esto alcanza para no pasar a ausente mientras el usuario interactúa.
const ACTIVITY_INTERVAL_MS = 30_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Token más reciente: el guardado por la renovación (si hay) o el del estado de React. */
function latestAccessToken(fallback: string): string {
  return getStoredSession()?.access_token ?? fallback;
}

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
 * Mantiene UNA conexión de presencia por sesión. Conectarse ya marca al usuario "en línea"
 * para los demás, aunque no tenga abierta ninguna lista de miembros; por eso el provider va
 * en la raíz de la app y no dentro de cada pantalla.
 *
 * - Quien necesita ver el estado de otros llama a `useUserPresence(ids)`: el provider lleva
 *   la cuenta de qué ids mira cada componente (conteo de referencias) y suscribe solo esos.
 * - CA2: la app reporta actividad con `reportActivity()`; el servidor decide la ausencia.
 * - CA3: `setChoice()` cambia la elección manual (no molestar / invisible / automático).
 *
 * Reconexión: las rooms se pierden al reconectar, así que en CADA `connect` se vuelve a
 * suscribir todo lo que se mira y se reenvía la elección manual (vive solo en la sesión).
 */
export function PresenceProvider({ children, createSocket = io }: PresenceProviderProps) {
  const { user, accessToken } = useAuth();
  const userId = user?.id ?? null;
  const [presence, dispatchPresence] = useReducer(userPresenceReducer, initialUserPresence);
  const [activities, dispatchActivity] = useReducer(userActivityReducer, initialUserActivity);
  // Snapshot, forget y reset valen para los dos estados (presencia y actividad).
  const dispatch = useCallback((action: SharedAction) => {
    dispatchPresence(action);
    dispatchActivity(action);
  }, []);
  const [isConnected, setIsConnected] = useState(false);
  const [choice, setChoiceState] = useState<PresenceChoice>('auto');
  const socketRef = useRef<Socket | null>(null);
  const choiceRef = useRef<PresenceChoice>('auto');
  const lastActivityRef = useRef(0);
  // Ids que algún componente mira -> cuántos componentes los miran.
  // Se conserva al recrear el socket (renovación de token): el nuevo connect re-suscribe todo.
  const watchedRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (!userId || !accessToken) {
      watchedRef.current.clear();
      choiceRef.current = 'auto';
      setChoiceState('auto');
      dispatch({ type: 'reset' });
      return;
    }
    const config = getDiscordiaConfig();

    // Mismo criterio que voz: el gateway autentica el upgrade leyendo ?token=, y
    // discordia-presence vuelve a verificar el JWT desde `auth`. El token se toma del
    // storage (ver latestAccessToken): el estado de React puede haber quedado con el
    // token vencido si la renovación ocurrió dentro de api/client.ts.
    const token = latestAccessToken(accessToken);
    const socket: Socket = createSocket(config.presenceSocketUrl, {
      path: PRESENCE_SOCKET_PATH,
      auth: { token },
      query: { token },
      transports: ['websocket'],
      ...config.socketOptions,
    });
    socketRef.current = socket;

    // El access token dura minutos: cada reintento de conexión usa el último guardado,
    // o el gateway rechaza el upgrade con 401 y el socket queda reintentando para siempre.
    socket.io.on('reconnect_attempt', () => {
      const latest = latestAccessToken(accessToken);
      socket.auth = { token: latest };
      socket.io.opts.query = { ...socket.io.opts.query, token: latest };
    });

    const onConnect = () => {
      setIsConnected(true);
      subscribeAll(socket, [...watchedRef.current.keys()], dispatch);
      if (choiceRef.current !== 'auto') socket.emit('presence:set-status', { status: choiceRef.current });
    };
    const onDisconnect = () => setIsConnected(false);
    const onChanged = (event: PresenceChangedEvent) => dispatchPresence({ type: 'changed', event });
    const onActivityChanged = (event: PresenceActivityChangedEvent) =>
      dispatchActivity({ type: 'changed', event });

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('presence:changed', onChanged);
    socket.on('presence:activity-changed', onActivityChanged);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('presence:changed', onChanged);
      socket.off('presence:activity-changed', onActivityChanged);
      socket.io.off('reconnect_attempt');
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, [userId, accessToken, createSocket, dispatch]);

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
  }, [dispatch]);

  const setChoice = useCallback<PresenceContextValue['setChoice']>((next) => {
    choiceRef.current = next;
    setChoiceState(next);
    const socket = socketRef.current;
    if (socket?.connected) socket.emit('presence:set-status', { status: next });
    // Sin conexión, el próximo connect reenvía la elección (ver onConnect).
  }, []);

  const reportActivity = useCallback<PresenceContextValue['reportActivity']>(() => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    const now = Date.now();
    if (now - lastActivityRef.current < ACTIVITY_INTERVAL_MS) return;
    lastActivityRef.current = now;
    socket.emit('presence:activity');
  }, []);

  const value = useMemo<PresenceContextValue>(
    () => ({ presence, activities, isConnected, watch, choice, setChoice, reportActivity }),
    [presence, activities, isConnected, watch, choice, setChoice, reportActivity],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

type SharedAction =
  | { type: 'snapshot'; ack: PresenceSubscribeAck }
  | { type: 'forget'; userIds: string[] }
  | { type: 'reset' };

function subscribeAll(socket: Socket, userIds: string[], dispatch: (action: SharedAction) => void) {
  for (const part of chunks(userIds, SUBSCRIBE_CHUNK)) {
    socket.emit('presence:subscribe', { userIds: part }, (ack: PresenceSubscribeAck | { error: string }) => {
      if ('error' in ack) return; // payload inválido o presencia no disponible: se reintenta en el próximo connect
      dispatch({ type: 'snapshot', ack });
    });
  }
}
