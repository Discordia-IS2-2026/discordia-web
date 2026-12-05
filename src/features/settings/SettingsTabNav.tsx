import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

import { cx } from '../../ui/cx';

export interface SettingsTabItem<Id extends string> {
  id: Id;
  label: string;
}

interface SettingsTabNavProps<Id extends string> {
  /** Las pestañas visibles, en orden. */
  items: ReadonlyArray<SettingsTabItem<Id>>;
  active: Id;
  onSelect: (id: Id) => void;
  /** Lista vertical (escritorio) o fila desplazable (móvil). */
  orientation: 'vertical' | 'horizontal';
  panelId: string;
  /** Prefijo del id de cada pestaña (el panel la referencia con aria-labelledby). */
  idPrefix: string;
  /** Nombre accesible de la lista de pestañas. */
  label: string;
}

/**
 * Pestañas de un panel de ajustes a pantalla completa con el patrón ARIA de tabs:
 * flechas, Inicio y Fin mueven el foco y seleccionan; solo la activa es tabulable.
 */
export function SettingsTabNav<Id extends string>({
  items,
  active,
  onSelect,
  orientation,
  panelId,
  idPrefix,
  label,
}: SettingsTabNavProps<Id>) {
  const refs = useRef<Partial<Record<Id, HTMLButtonElement | null>>>({});
  const vertical = orientation === 'vertical';
  const ids = items.map((item) => item.id);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = vertical ? 'ArrowDown' : 'ArrowRight';
    const previous = vertical ? 'ArrowUp' : 'ArrowLeft';
    const index = ids.indexOf(active);
    let target: number | null = null;
    if (event.key === next) target = (index + 1) % ids.length;
    else if (event.key === previous) target = (index - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = ids.length - 1;
    if (target === null) return;
    event.preventDefault();
    onSelect(ids[target]);
    refs.current[ids[target]]?.focus();
  };

  return (
    <div
      aria-label={label}
      aria-orientation={orientation}
      className={vertical ? 'space-y-1' : 'flex gap-1 overflow-x-auto'}
      onKeyDown={move}
      role="tablist"
    >
      {items.map((item) => {
        const selected = item.id === active;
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
            id={`${idPrefix}${item.id}`}
            key={item.id}
            onClick={() => onSelect(item.id)}
            ref={(element) => {
              refs.current[item.id] = element;
            }}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
