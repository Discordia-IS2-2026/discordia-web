import { useCallback, useRef, useState } from 'react';

import { ContextMenu } from '../../components/ContextMenu';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/Icon';

interface AuditFilterOption {
  value: string;
  label: string;
  shortLabel?: string;
  icon?: IconName;
  userId?: string;
  avatarUrl?: string | null;
}

const decoration = (option: AuditFilterOption) =>
  option.userId ? (
    <Avatar id={option.userId} name={option.label} src={option.avatarUrl} tone="tone-brand" />
  ) : option.icon === 'users' ? (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-fg-subtle">
      <Icon name="users" />
    </span>
  ) : option.icon ? (
    <Icon className="shrink-0 text-fg-subtle" name={option.icon} />
  ) : null;

/** Column filter: the menu stays inside the dialog and outside the table's scroll area. */
export function AuditLogFilter({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: AuditFilterOption[];
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; target: HTMLElement | null } | null>(
    null,
  );
  const selected = options.find((option) => option.value === value) ?? options[0];
  const close = useCallback((restoreFocus = true) => {
    setMenu(null);
    if (restoreFocus) trigger.current?.focus();
  }, []);
  const open = () => {
    const bounds = trigger.current!.getBoundingClientRect();
    setMenu({ x: bounds.left, y: bounds.bottom + 6, target: trigger.current!.closest('dialog') });
  };

  return (
    <>
      <span className="mb-2 block text-[10px] font-bold text-fg-faint uppercase">{label}</span>
      <button
        type="button"
        ref={trigger}
        disabled={disabled}
        aria-label={`Filtrar ${label}: ${selected.label}`}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        title={selected.label}
        className="flex min-h-10 w-full min-w-0 items-center gap-3 rounded-xl text-left text-sm font-semibold text-fg normal-case transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={() => (menu ? close() : open())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open();
          }
        }}
      >
        {decoration(selected)}
        <span className="min-w-0 flex-1 truncate">{selected.shortLabel ?? selected.label}</span>
        <Icon className="shrink-0 text-fg-subtle" name="chevron" size={14} />
      </button>
      {menu && !disabled && (
        <ContextMenu
          label={`Filtrar ${label}`}
          x={menu.x}
          y={menu.y}
          portalTarget={menu.target}
          onClose={close}
          className="w-72! max-h-80 rounded-xl!"
        >
          {options.map((option) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={option.value === value}
              className="flex items-center gap-3 text-sm!"
              key={option.value}
              onClick={() => {
                onChange(option.value);
                close();
              }}
            >
              {decoration(option)}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.value === value && <Icon name="check" size={14} />}
            </button>
          ))}
        </ContextMenu>
      )}
    </>
  );
}
