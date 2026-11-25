import { useContext, useEffect, useRef } from 'react';

import { NotificationEventsContext } from '../realtime/NotificationEventsContext';
import type { MessageAlert } from '../realtime/NotificationEventsContext';

/**
 * Avisa cada mensaje que merece sonar: menciones con aviso, mensajes de canales
 * con nivel `all` y DMs (UnreadProvider ya descarta los propios, los repetidos y
 * los de la conversación a la vista). Sin UnreadProvider no llega ninguno.
 */
export function useMessageAlerts(onAlert: (alert: MessageAlert) => void): void {
  const { subscribe } = useContext(NotificationEventsContext);
  const callback = useRef(onAlert);
  callback.current = onAlert;

  useEffect(() => subscribe({ onMessageAlert: (alert) => callback.current(alert) }), [subscribe]);
}
