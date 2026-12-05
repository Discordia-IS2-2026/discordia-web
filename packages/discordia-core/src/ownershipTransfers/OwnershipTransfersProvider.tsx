import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';

import { ownershipTransfersApi } from '../api/ownershipTransfers';
import { readStatesApi } from '../api/readStates';
import { AuthContext } from '../auth/AuthContext';
import { NotificationEventsContext } from '../realtime/NotificationEventsContext';
import type {
  OwnershipTransferUpdatedEvent,
  UserOwnershipTransfer,
} from '../types/ownershipTransfer';

/**
 * Transferencias de propiedad del usuario actual, compartidas por toda la app.
 *
 * - `transfers` y `pendingCount` salen de GET /ownership-transfers/me (servers): la
 *   verdad de lo pendiente, incluidas las pedidas antes de que existieran los avisos.
 *   Se recarga al entrar, en cada (re)conexión del socket de notificaciones y con
 *   cada `ownership_transfer.updated` (es solo un aviso, como friend.updated).
 * - `unreadCount` sale de discordia-notifications (GET /read-states/ownership-transfers):
 *   el punto de la campana. No suma al contador de menciones. Lo actualizan el
 *   socket (`ownership_transfer.updated` y `.read_state`) y el ack-all.
 *
 * Tiene que estar dentro de UnreadProvider (de ahí salen los eventos del socket).
 */

export interface OwnershipTransfersContextValue {
  /** Transferencias PENDING donde el usuario es dueño o destinatario. */
  transfers: UserOwnershipTransfer[];
  /** true hasta la primera carga. */
  loading: boolean;
  /** La última carga falló (se muestran los datos anteriores, si había). */
  loadError: boolean;
  /**
   * Solicitudes PENDING entrantes (toUserId = yo) de servidores no suspendidos: el
   * contador de la corona.
   */
  pendingCount: number;
  /** Avisos de transferencia sin leer (el punto de la campana). */
  unreadCount: number;
  reload: () => void;
  /** Marca leídos los avisos de transferencia (ack). Nunca tira: un fallo se loguea. */
  markRead: () => Promise<void>;
  /** Se suscribe a `ownership_transfer.updated` (p. ej. el modal abierto). Devuelve la baja. */
  onUpdated: (listener: (event: OwnershipTransferUpdatedEvent) => void) => () => void;
}

/** Sin provider (tests, mobile mientras no lo monte): sin transferencias ni avisos. */
export const OwnershipTransfersContext = createContext<OwnershipTransfersContextValue>({
  transfers: [],
  loading: false,
  loadError: false,
  pendingCount: 0,
  unreadCount: 0,
  reload: () => undefined,
  markRead: async () => undefined,
  onUpdated: () => () => undefined,
});

export interface OwnershipTransfersProviderProps extends PropsWithChildren {
  /** Servidores suspendidos: sus solicitudes no cuentan en `pendingCount`. */
  isServerSuspended?: (serverId: string) => boolean;
  /** Inyectables para tests. */
  api?: Pick<typeof ownershipTransfersApi, 'listMine'>;
  readStates?: Pick<typeof readStatesApi, 'ownershipTransfers' | 'ackOwnershipTransfers'>;
}

const lower = (id: string) => id.toLowerCase();
const notSuspended = () => false;

export function OwnershipTransfersProvider({
  isServerSuspended = notSuspended,
  api = ownershipTransfersApi,
  readStates = readStatesApi,
  children,
}: OwnershipTransfersProviderProps) {
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const notificationEvents = useContext(NotificationEventsContext);

  const [transfers, setTransfers] = useState<UserOwnershipTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const listControllerRef = useRef<AbortController | null>(null);
  const unreadControllerRef = useRef<AbortController | null>(null);
  const updatedListenersRef = useRef(new Set<(event: OwnershipTransferUpdatedEvent) => void>());

  const loadTransfers = useCallback(async () => {
    if (!userId) return;
    listControllerRef.current?.abort();
    const controller = new AbortController();
    listControllerRef.current = controller;
    try {
      const result = await api.listMine(controller.signal);
      if (controller.signal.aborted) return;
      setTransfers(result.data);
      setLoadError(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn('[ownership-transfers] could not load the pending transfers', error);
      setLoadError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [api, userId]);

  const loadUnread = useCallback(async () => {
    if (!userId) return;
    unreadControllerRef.current?.abort();
    const controller = new AbortController();
    unreadControllerRef.current = controller;
    try {
      const result = await readStates.ownershipTransfers(controller.signal);
      if (!controller.signal.aborted) setUnreadCount(result.unreadCount);
    } catch (error) {
      // Un backend sin el endpoint (o caído): sin punto, nunca un error visible.
      if (!controller.signal.aborted)
        console.warn('[ownership-transfers] could not load the unread count', error);
    }
  }, [readStates, userId]);

  const reload = useCallback(() => {
    void loadTransfers();
    void loadUnread();
  }, [loadTransfers, loadUnread]);

  useEffect(() => {
    setTransfers([]);
    setUnreadCount(0);
    setLoading(Boolean(userId));
    setLoadError(false);
    if (!userId) return;
    reload();
    return () => {
      listControllerRef.current?.abort();
      unreadControllerRef.current?.abort();
    };
  }, [userId, reload]);

  useEffect(
    () =>
      notificationEvents.subscribe({
        // Lo que cambió con el socket caído se recupera al reconectar.
        onConnect: reload,
        onOwnershipTransferUpdated: (event) => {
          setUnreadCount(event.unreadCount);
          void loadTransfers();
          for (const listener of updatedListenersRef.current) {
            try {
              listener(event);
            } catch (error) {
              console.warn('[ownership-transfers] update listener failed', error);
            }
          }
        },
        onOwnershipTransferReadState: (event) => setUnreadCount(event.unreadCount),
        onAllRead: () => setUnreadCount(0),
      }),
    [notificationEvents, reload, loadTransfers],
  );

  const markRead = useCallback(async () => {
    if (!userId) return;
    // Optimista: el punto se apaga ya; el socket confirma el valor real.
    setUnreadCount(0);
    try {
      await readStates.ackOwnershipTransfers();
    } catch (error) {
      console.warn('[ownership-transfers] could not mark the notices as read', error);
      void loadUnread();
    }
  }, [readStates, userId, loadUnread]);

  const onUpdated = useCallback((listener: (event: OwnershipTransferUpdatedEvent) => void) => {
    updatedListenersRef.current.add(listener);
    return () => {
      updatedListenersRef.current.delete(listener);
    };
  }, []);

  const pendingCount = useMemo(() => {
    if (!userId) return 0;
    const me = lower(userId);
    return transfers.filter(
      (transfer) =>
        transfer.status === 'PENDING' &&
        lower(transfer.toUserId) === me &&
        !isServerSuspended(transfer.serverId),
    ).length;
  }, [transfers, userId, isServerSuspended]);

  const value = useMemo<OwnershipTransfersContextValue>(
    () => ({
      transfers,
      loading,
      loadError,
      pendingCount,
      unreadCount,
      reload,
      markRead,
      onUpdated,
    }),
    [transfers, loading, loadError, pendingCount, unreadCount, reload, markRead, onUpdated],
  );

  return (
    <OwnershipTransfersContext.Provider value={value}>
      {children}
    </OwnershipTransfersContext.Provider>
  );
}

export const useOwnershipTransfers = (): OwnershipTransfersContextValue =>
  useContext(OwnershipTransfersContext);
