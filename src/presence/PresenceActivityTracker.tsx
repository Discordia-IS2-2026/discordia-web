import { useEffect } from 'react';

import { usePresenceControls } from '@discordia/core';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;

/**
 * CA2: reporta la actividad del usuario (interacción con la pestaña visible). No decide la
 * ausencia: eso lo hace el servidor al faltar heartbeats por el umbral configurado.
 */
export function PresenceActivityTracker() {
  const { reportActivity } = usePresenceControls();

  useEffect(() => {
    const onActivity = () => {
      if (document.visibilityState === 'visible') reportActivity();
    };
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true });
    document.addEventListener('visibilitychange', onActivity);
    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
      document.removeEventListener('visibilitychange', onActivity);
    };
  }, [reportActivity]);

  return null;
}
