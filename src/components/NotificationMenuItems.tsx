import { useId, useRef, useState } from 'react';

import { DEFAULT_NOTIFICATION_LEVEL } from '@discordia/core';
import type { NotificationLevel, NotificationSettingInput } from '@discordia/core';

const NOTIFICATION_LEVEL_LABELS: Record<NotificationLevel, string> = {
  all: 'Todos',
  mentions: 'Solo menciones',
  none: 'Ninguno',
};

const LEVELS: NotificationLevel[] = ['all', 'mentions', 'none'];

/**
 * "Silenciar …" y "Notificaciones ▸" dentro de un ContextMenu. Cada elección llama
 * a onChange con la preferencia completa.
 *
 * Con `inherit` (canal) hay una opción más para volver a heredar (level null). Sin
 * él (servidor), level null es el default (Solo menciones): se muestra marcado y
 * elegirlo guarda null, para no guardar algo equivalente al default.
 */
export function NotificationMenuItems({
  muteLabel,
  muteHint,
  levelHints = {},
  withSeparator = false,
  setting,
  inherit,
  onChange,
}: {
  muteLabel: string;
  /** Texto de ayuda bajo la opción de silenciar. */
  muteHint?: string;
  /** Texto de ayuda bajo cada nivel. */
  levelHints?: Partial<Record<NotificationLevel, string>>;
  /** Separador arriba, cuando el menú tiene otros ítems antes. */
  withSeparator?: boolean;
  /** Lo configurado en este scope (sin configurar: level null, muted false). */
  setting: NotificationSettingInput;
  /** "Usar la del servidor" y el nivel que se heredaría (se muestra entre paréntesis). */
  inherit?: { label: string; level: NotificationLevel };
  onChange: (setting: NotificationSettingInput) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const focusFirstLevel = () =>
    requestAnimationFrame(() => group.current?.querySelector<HTMLButtonElement>('button')?.focus());

  const options: {
    key: string;
    label: string;
    hint?: string;
    checked: boolean;
    level: NotificationLevel | null;
  }[] = inherit
    ? [
        ...LEVELS.map((level) => ({
          key: level,
          label: NOTIFICATION_LEVEL_LABELS[level],
          hint: levelHints[level],
          checked: setting.level === level,
          level,
        })),
        {
          key: 'inherit',
          label: `${inherit.label} (${NOTIFICATION_LEVEL_LABELS[inherit.level]})`,
          checked: setting.level === null,
          level: null,
        },
      ]
    : LEVELS.map((level) => ({
        key: level,
        label: NOTIFICATION_LEVEL_LABELS[level],
        hint: levelHints[level],
        checked: (setting.level ?? DEFAULT_NOTIFICATION_LEVEL) === level,
        level: level === DEFAULT_NOTIFICATION_LEVEL ? null : level,
      }));

  return (
    <>
      {withSeparator && <div className="context-menu-separator" role="separator" />}
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={setting.muted}
        aria-label={muteHint ? muteLabel : undefined}
        aria-describedby={muteHint ? `${hintId}-mute` : undefined}
        className="context-menu-check"
        onClick={() => onChange({ level: setting.level, muted: !setting.muted })}
      >
        <MenuItemText hint={muteHint} hintId={`${hintId}-mute`} label={muteLabel} />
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
          {options.map(({ key, label, hint, checked, level }) => (
            <button
              key={key}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              aria-label={hint ? label : undefined}
              aria-describedby={hint ? `${hintId}-${key}` : undefined}
              className="context-menu-check"
              onClick={() => onChange({ level, muted: setting.muted })}
            >
              <MenuItemText hint={hint} hintId={`${hintId}-${key}`} label={label} />
              {checked && <span aria-hidden="true">●</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** El texto del ítem y, si hay, su ayuda en una línea chica debajo (aria-describedby). */
function MenuItemText({ label, hint, hintId }: { label: string; hint?: string; hintId: string }) {
  if (!hint) return <>{label}</>;
  return (
    <span className="context-menu-text">
      {label}
      <span className="context-menu-hint" id={hintId}>
        {hint}
      </span>
    </span>
  );
}
