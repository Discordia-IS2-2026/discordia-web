import { useRef, useState } from 'react';

import type { NotificationLevel, NotificationSettingInput } from '@discordia/core';

const NOTIFICATION_LEVEL_LABELS: Record<NotificationLevel, string> = {
  all: 'Todos',
  mentions: 'Solo menciones',
  none: 'Ninguno',
};

/**
 * "Silenciar …" y "Notificaciones ▸" (niveles más "heredar") dentro de un
 * ContextMenu. Cada elección llama a onChange con la preferencia completa.
 */
export function NotificationMenuItems({
  muteLabel,
  withSeparator = false,
  setting,
  inheritLabel,
  inheritedLevel,
  onChange,
}: {
  muteLabel: string;
  /** Separador arriba, cuando el menú tiene otros ítems antes. */
  withSeparator?: boolean;
  /** Lo configurado en este scope (sin configurar: level null, muted false). */
  setting: NotificationSettingInput;
  /** "Usar la del servidor" / "Usar la predeterminada". */
  inheritLabel: string;
  /** El nivel que se heredaría, para mostrarlo junto a inheritLabel. */
  inheritedLevel: NotificationLevel;
  onChange: (setting: NotificationSettingInput) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const focusFirstLevel = () =>
    requestAnimationFrame(() => group.current?.querySelector<HTMLButtonElement>('button')?.focus());
  const options: { level: NotificationLevel | null; label: string }[] = [
    { level: 'all', label: NOTIFICATION_LEVEL_LABELS.all },
    { level: 'mentions', label: NOTIFICATION_LEVEL_LABELS.mentions },
    { level: 'none', label: NOTIFICATION_LEVEL_LABELS.none },
    { level: null, label: `${inheritLabel} (${NOTIFICATION_LEVEL_LABELS[inheritedLevel]})` },
  ];

  return (
    <>
      {withSeparator && <div className="context-menu-separator" role="separator" />}
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={setting.muted}
        className="context-menu-check"
        onClick={() => onChange({ level: setting.level, muted: !setting.muted })}
      >
        {muteLabel}
        {setting.muted && <span aria-hidden="true">✓</span>}
      </button>
      <button
        ref={toggle}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={expanded}
        className="context-menu-submenu"
        onClick={() => setExpanded((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowRight') return;
          event.preventDefault();
          setExpanded(true);
          focusFirstLevel();
        }}
      >
        Notificaciones
        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
      </button>
      {expanded && (
        <div
          ref={group}
          className="context-menu-group"
          role="group"
          aria-label="Notificaciones"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft') return;
            event.preventDefault();
            setExpanded(false);
            toggle.current?.focus();
          }}
        >
          {options.map(({ level, label }) => (
            <button
              key={level ?? 'inherit'}
              type="button"
              role="menuitemradio"
              aria-checked={setting.level === level}
              className="context-menu-check"
              onClick={() => onChange({ level, muted: setting.muted })}
            >
              {label}
              {setting.level === level && <span aria-hidden="true">●</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
