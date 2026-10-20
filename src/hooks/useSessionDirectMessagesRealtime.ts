import { useContext } from 'react';
import { DirectMessagesRealtimeContext } from '../realtime/DirectMessagesRealtimeContext';

export function useSessionDirectMessagesRealtime() {
  const realtime = useContext(DirectMessagesRealtimeContext);
  if (!realtime) {
    throw new Error('useSessionDirectMessagesRealtime requires DirectMessagesRealtimeProvider');
  }
  return realtime;
}
