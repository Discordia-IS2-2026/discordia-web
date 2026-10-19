import { useContext } from 'react';

import { UnreadContext } from './UnreadContext';

/** Estado de no leídos de `UnreadProvider` (sin provider: todo leído, acciones no-op). */
export function useUnread() {
  return useContext(UnreadContext);
}
