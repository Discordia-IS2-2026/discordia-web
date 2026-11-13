import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

import { cx } from '../../ui/cx';
import { ADMIN_TABS } from './adminTabs';
import type { AdminTab } from './adminTabs';

interface AdminTabNavProps {
  tabs: AdminTab[];
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
  /** Lista vertical (escritorio) o fila desplazable (móvil). */
  orientation: 'vertical' | 'horizontal';
  panelId: string;
}

/**
 * Pestañas del panel de administración con el patrón ARIA de tabs: flechas,
 * Inicio y Fin mueven el foco y seleccionan; solo la activa es tabulable.
 */
export function AdminTabNav({ tabs, active, onSelect, orientation, panelId }: AdminTabNavProps) {
  const refs = useRef<Partial<Record<AdminTab, HTMLButtonElement | null>>>({});
  const vertical = orientation === 'vertical';

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = vertical ? 'ArrowDown' : 'ArrowRight';
    const previous = vertical ? 'ArrowUp' : 'ArrowLeft';
    const index = tabs.indexOf(active);
    let target: number | null = null;
    if (event.key === next) target = (index + 1) % tabs.length;
    else if (event.key === previous) target = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = tabs.length - 1;
    if (target === null) return;
    event.preventDefault();
    onSelect(tabs[target]);
    refs.current[tabs[target]]?.focus();
  };

  return (
    <div
      aria-label="Secciones de administración"
      aria-orientation={orientation}
      className={vertical ? 'space-y-1' : 'flex gap-1 overflow-x-auto'}
      onKeyDown={move}
      role="tablist"
    >
      {ADMIN_TABS.filter((tab) => tabs.includes(tab.id)).map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            aria-controls={panelId}
            aria-selected={selected}
            data-autofocus={selected || undefined}
            className={cx(
              'font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
              vertical
                ? 'w-full rounded-xl px-3 py-2.5 text-left text-sm'
                : 'shrink-0 rounded-lg px-3 py-2 text-xs',
              selected ? 'bg-primary-500 text-fg' : 'text-fg-subtle hover:bg-white/5 hover:text-fg',
            )}
            id={`admin-tab-${tab.id}`}
            key={tab.id}
            onClick={() => onSelect(tab.id)}
            ref={(element) => {
              refs.current[tab.id] = element;
            }}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
