import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ChannelSettingsSection = 'general' | 'permissions';

export function ChannelContextMenu({
  name,
  x,
  y,
  onClose,
  onSelect,
}: {
  name: string;
  x: number;
  y: number;
  onClose: (restoreFocus?: boolean) => void;
  onSelect: (section: ChannelSettingsSection) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const bounds = menu.current!.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8)),
    });
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [x, y]);
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) onClose(false);
    };
    const dismiss = () => onClose(false);
    const scroll = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) dismiss();
    };
    document.addEventListener('mousedown', outside);
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menu}
      className="member-context-menu channel-context-menu"
      role="menu"
      aria-label={`Opciones de ${name}`}
      style={position}
      onKeyDown={(event) => {
        const items = Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('button'));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === 'Tab') onClose(false);
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}
    >
      <button type="button" role="menuitem" onClick={() => onSelect('general')}>
        Editar canal
      </button>
      <button type="button" role="menuitem" onClick={() => onSelect('permissions')}>
        Editar permisos
      </button>
    </div>,
    document.body,
  );
}
