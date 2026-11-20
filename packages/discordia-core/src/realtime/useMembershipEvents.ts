import { useContext, useEffect, useRef } from 'react';

import { MembershipEventsContext } from './MembershipEventsContext';
import type { MembershipEventListeners } from './MembershipEventsContext';

/**
 * Escucha los cambios de membresía que llegan por el socket de notificaciones
 * (el mismo que abre UnreadProvider). Los handlers pueden cambiar en cada
 * render: siempre se llama a la última versión.
 */
export function useMembershipEvents(listeners: MembershipEventListeners): void {
  const { subscribe } = useContext(MembershipEventsContext);
  const listenersRef = useRef(listeners);
  listenersRef.current = listeners;

  useEffect(
    () =>
      subscribe({
        onRevoked: (event) => listenersRef.current.onRevoked?.(event),
        onMemberAdded: (event) => listenersRef.current.onMemberAdded?.(event),
        onMemberRemoved: (event) => listenersRef.current.onMemberRemoved?.(event),
        onServerSuspended: (event) => listenersRef.current.onServerSuspended?.(event),
        onServerReactivated: (event) => listenersRef.current.onServerReactivated?.(event),
        onServerDeleted: (event) => listenersRef.current.onServerDeleted?.(event),
        onServerUpdated: (event) => listenersRef.current.onServerUpdated?.(event),
        onReportCreated: (event) => listenersRef.current.onReportCreated?.(event),
        onReportResolved: (event) => listenersRef.current.onReportResolved?.(event),
        onMemberTimeoutChanged: (event) => listenersRef.current.onMemberTimeoutChanged?.(event),
      }),
    [subscribe],
  );
}
