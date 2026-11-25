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

import { friendsApi } from '../api/friends';
import { AuthContext } from '../auth/AuthContext';
import { NotificationEventsContext } from '../realtime/NotificationEventsContext';
import type {
  FriendEntry,
  FriendRelationship,
  FriendRequestResult,
  FriendRequestTarget,
  FriendUpdatedEvent,
  FriendsList,
} from '../types/friends';
import type { PublicUser } from '../types/user';

/**
 * Amigos y solicitudes del usuario actual, compartidos por toda la app (US Amigos).
 *
 * - Carga GET /users/me/friends al entrar, en cada (re)conexión del socket de
 *   notificaciones y con cada `friend.updated`. El evento es solo un aviso: la
 *   verdad la da siempre el GET (los eventos pueden llegar fuera de orden).
 * - Las acciones llaman a la API y después recargan. No hay updates optimistas:
 *   el botón queda ocupado hasta que users responde.
 * - `onIncomingRequest` avisa una solicitud nueva (para el toast), con el perfil ya
 *   resuelto de la lista recargada.
 *
 * Tiene que estar dentro de UnreadProvider (de ahí salen los eventos del socket).
 */

export interface FriendsContextValue {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
  /** true hasta la primera carga. */
  loading: boolean;
  /** La última carga falló (se muestran los datos anteriores, si había). */
  loadError: boolean;
  /** Solicitudes entrantes sin responder: el contador de la pestaña Amigos. */
  pendingCount: number;
  /** Relación con un usuario según la lista cargada ('none' si no figura). */
  relationshipOf: (userId: string) => FriendRelationship;
  /** Usuarios con una acción en curso (para deshabilitar sus botones). */
  isBusy: (userId: string) => boolean;
  /** Las acciones tiran el ApiError: el que llama muestra friendErrorMessage(error). */
  sendRequest: (target: FriendRequestTarget) => Promise<FriendRequestResult>;
  accept: (userId: string) => Promise<void>;
  remove: (userId: string) => Promise<void>;
  reload: () => void;
  /** Se suscribe a las solicitudes nuevas que llegan en vivo. Devuelve la baja. */
  onIncomingRequest: (listener: (user: PublicUser) => void) => () => void;
}

const EMPTY: FriendsList = { friends: [], incoming: [], outgoing: [] };

const noop = async () => undefined;

/** Sin provider (tests, pantallas fuera del shell): sin amigos y sin acciones. */
export const FriendsContext = createContext<FriendsContextValue>({
  ...EMPTY,
  loading: false,
  loadError: false,
  pendingCount: 0,
  relationshipOf: () => 'none',
  isBusy: () => false,
  sendRequest: () => Promise.reject(new Error('FriendsProvider no está montado')),
  accept: noop,
  remove: noop,
  reload: () => undefined,
  onIncomingRequest: () => () => undefined,
});

export interface FriendsProviderProps extends PropsWithChildren {
  /** Inyectable para tests. */
  api?: Pick<typeof friendsApi, 'list' | 'sendRequest' | 'accept' | 'remove'>;
}

const lower = (id: string) => id.toLowerCase();

export function FriendsProvider({ api = friendsApi, children }: FriendsProviderProps) {
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const notificationEvents = useContext(NotificationEventsContext);

  const [list, setList] = useState<FriendsList>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const controllerRef = useRef<AbortController | null>(null);
  const incomingListenersRef = useRef(new Set<(user: PublicUser) => void>());
  // Ids de solicitudes avisadas por socket que esperan la recarga para el toast.
  const announceRef = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!userId) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await api.list(controller.signal);
      if (controller.signal.aborted) return;
      setList(result);
      setLoadError(false);
      if (announceRef.current.size > 0) {
        for (const entry of result.incoming) {
          if (!announceRef.current.has(lower(entry.user.id))) continue;
          for (const listener of incomingListenersRef.current) listener(entry.user);
        }
        announceRef.current.clear();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn('[friends] could not load the friends list', error);
      setLoadError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [api, userId]);

  useEffect(() => {
    setList(EMPTY);
    setLoading(Boolean(userId));
    setLoadError(false);
    if (!userId) return;
    void load();
    return () => controllerRef.current?.abort();
  }, [userId, load]);

  useEffect(
    () =>
      notificationEvents.subscribe({
        // Lo que cambió con el socket caído se recupera al reconectar.
        onConnect: () => void load(),
        onFriendUpdated: (event: FriendUpdatedEvent) => {
          if (event.kind === 'request_received') announceRef.current.add(lower(event.userId));
          void load();
        },
      }),
    [notificationEvents, load],
  );

  const withBusy = useCallback(
    async <T,>(targetId: string | null, action: () => Promise<T>): Promise<T> => {
      const key = targetId ? lower(targetId) : null;
      if (key) setBusy((previous) => new Set(previous).add(key));
      try {
        return await action();
      } finally {
        if (key)
          setBusy((previous) => {
            const next = new Set(previous);
            next.delete(key);
            return next;
          });
        void load();
      }
    },
    [load],
  );

  const value = useMemo<FriendsContextValue>(() => {
    const relationships = new Map<string, FriendRelationship>();
    for (const entry of list.friends) relationships.set(lower(entry.user.id), 'friends');
    for (const entry of list.incoming) relationships.set(lower(entry.user.id), 'incoming');
    for (const entry of list.outgoing) relationships.set(lower(entry.user.id), 'outgoing');
    return {
      ...list,
      loading,
      loadError,
      pendingCount: list.incoming.length,
      relationshipOf: (id) => relationships.get(lower(id)) ?? 'none',
      isBusy: (id) => busy.has(lower(id)),
      sendRequest: (target) =>
        withBusy('userId' in target ? target.userId : null, () => api.sendRequest(target)),
      accept: (id) => withBusy(id, () => api.accept(id)).then(() => undefined),
      remove: (id) => withBusy(id, () => api.remove(id)),
      reload: () => void load(),
      onIncomingRequest: (listener) => {
        incomingListenersRef.current.add(listener);
        return () => {
          incomingListenersRef.current.delete(listener);
        };
      },
    };
  }, [list, loading, loadError, busy, withBusy, api, load]);

  return <FriendsContext.Provider value={value}>{children}</FriendsContext.Provider>;
}

export function useFriends(): FriendsContextValue {
  return useContext(FriendsContext);
}
