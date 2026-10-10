import type { PropsWithChildren } from 'react';
import { useAuth, useDirectMessagesRealtime } from '@discordia/core';
import { DirectMessagesRealtimeContext } from './DirectMessagesRealtimeContext';

const ignoreEvent = () => {};

function SessionConnection({ children }: PropsWithChildren) {
  const realtime = useDirectMessagesRealtime(ignoreEvent);

  return (
    <DirectMessagesRealtimeContext.Provider value={realtime}>
      {children}
    </DirectMessagesRealtimeContext.Provider>
  );
}

/** Keep one DM connection for the Web session, independently of the current page. */
export function DirectMessagesRealtimeProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();

  return <SessionConnection key={user?.id ?? 'signed-out'}>{children}</SessionConnection>;
}
