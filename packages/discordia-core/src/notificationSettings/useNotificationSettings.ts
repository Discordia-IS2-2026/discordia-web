import { useContext } from 'react';

import { NotificationSettingsContext } from './NotificationSettingsContext';
import type { NotificationSettingsContextValue } from './NotificationSettingsContext';

export function useNotificationSettings(): NotificationSettingsContextValue {
  return useContext(NotificationSettingsContext);
}
