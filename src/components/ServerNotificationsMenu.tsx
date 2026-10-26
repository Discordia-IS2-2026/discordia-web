import type { NotificationSettingInput } from '@discordia/core';
import { DEFAULT_NOTIFICATION_LEVEL, useNotificationSettings } from '@discordia/core';

import { ContextMenu } from './ContextMenu';
import { NotificationMenuItems } from './NotificationMenuItems';

/** Silenciar el servidor y su nivel de notificaciones (lo heredan sus canales). */
export function ServerNotificationsMenu({
  name,
  serverId,
  x,
  y,
  onClose,
  onChange,
}: {
  name: string;
  serverId: string;
  x: number;
  y: number;
  onClose: (restoreFocus?: boolean) => void;
  onChange: (setting: NotificationSettingInput) => void;
}) {
  const { serverSetting } = useNotificationSettings();
  const setting = serverSetting(serverId) ?? { level: null, muted: false };

  return (
    <ContextMenu
      className="channel-context-menu server-notifications-menu"
      label={`Opciones de ${name}`}
      x={x}
      y={y}
      onClose={onClose}
    >
      <NotificationMenuItems
        muteLabel="Silenciar servidor"
        setting={setting}
        inheritLabel="Usar la predeterminada"
        inheritedLevel={DEFAULT_NOTIFICATION_LEVEL}
        onChange={onChange}
      />
    </ContextMenu>
  );
}
