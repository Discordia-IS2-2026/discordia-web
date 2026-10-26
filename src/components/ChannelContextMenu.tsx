import type { NotificationSettingInput } from '@discordia/core';
import { useNotificationSettings } from '@discordia/core';

import { ContextMenu } from './ContextMenu';
import { NotificationMenuItems } from './NotificationMenuItems';

export type ChannelSettingsSection = 'general' | 'permissions';

/**
 * Opciones de un canal: las de edición solo para quien puede editarlo (onSelect);
 * silenciar y el nivel de notificaciones, para cualquier miembro y solo en canales de
 * texto (onNotificationChange).
 */
export function ChannelContextMenu({
  name,
  serverId,
  channelId,
  x,
  y,
  onClose,
  onSelect,
  onNotificationChange,
}: {
  name: string;
  serverId: string;
  channelId: string;
  x: number;
  y: number;
  onClose: (restoreFocus?: boolean) => void;
  onSelect?: (section: ChannelSettingsSection) => void;
  /** Solo canales de texto: los de voz no generan notificaciones. */
  onNotificationChange?: (setting: NotificationSettingInput) => void;
}) {
  const { channelSetting, effectiveLevel } = useNotificationSettings();
  const setting = channelSetting(channelId) ?? { level: null, muted: false };

  return (
    <ContextMenu
      className="channel-context-menu"
      label={`Opciones de ${name}`}
      x={x}
      y={y}
      onClose={onClose}
    >
      {onSelect && (
        <>
          <button type="button" role="menuitem" onClick={() => onSelect('general')}>
            Editar canal
          </button>
          <button type="button" role="menuitem" onClick={() => onSelect('permissions')}>
            Editar permisos
          </button>
        </>
      )}
      {onNotificationChange && (
        <NotificationMenuItems
          muteLabel="Silenciar canal"
          withSeparator={Boolean(onSelect)}
          setting={setting}
          inheritLabel="Usar la del servidor"
          inheritedLevel={effectiveLevel(serverId).level}
          onChange={onNotificationChange}
        />
      )}
    </ContextMenu>
  );
}
