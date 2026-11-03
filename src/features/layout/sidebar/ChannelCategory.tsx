import type { ReactNode } from 'react';

import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';
import { IconButton } from '../../../ui/IconButton';
import { setDragPreview } from './useSidebarReorder';
import type { SidebarReorder } from './useSidebarReorder';

interface ChannelCategoryProps {
  group: { id: string | null; name: string };
  collapsed: boolean;
  isEmpty: boolean;
  reorder: SidebarReorder;
  onToggle: () => void;
  /** Crear un canal en esta categoría (solo quien puede editar canales). */
  onCreateChannel?: () => void;
  children: ReactNode;
}

/** Encabezado plegable de una categoría con sus canales; también es zona de drop. */
export function ChannelCategory({
  group,
  collapsed,
  isEmpty,
  reorder,
  onToggle,
  onCreateChannel,
  children,
}: ChannelCategoryProps) {
  const hint = reorder.dropHint;
  const dropEdge =
    hint && hint.id === group.id && (hint.kind === 'category' || hint.kind === 'append')
      ? hint.edge
      : undefined;
  const listId = `category-${group.id}`;
  const draggable = Boolean(group.id) && reorder.canMoveCategories;

  return (
    <section
      aria-label={group.name}
      className={cx(
        'mb-4 rounded-xl transition-colors',
        reorder.dropCategoryId === group.id && 'bg-primary-500/5',
        reorder.draggedCategory?.id === group.id && 'opacity-40',
        dropEdge === 'before' && 'shadow-[inset_0_2px_0_var(--color-primary-400)]',
        dropEdge === 'after' && 'shadow-[inset_0_-2px_0_var(--color-primary-400)]',
      )}
      data-drop={dropEdge}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          reorder.clearHints();
      }}
      onDragOver={(event) => reorder.overCategory(event, group)}
      onDrop={(event) => void reorder.dropOnCategory(event, group.id)}
    >
      <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-bold tracking-wider text-fg-subtle uppercase">
        <button
          aria-controls={listId}
          aria-expanded={!collapsed}
          className="flex min-w-0 items-center gap-1 uppercase hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          draggable={draggable}
          onClick={onToggle}
          onDragEnd={reorder.endDrag}
          onDragStart={(event) => {
            if (!draggable || !group.id) {
              event.preventDefault();
              return;
            }
            event.stopPropagation();
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', group.id);
            setDragPreview(event, group.name);
            reorder.startCategory(group.id);
          }}
          title={
            draggable ? 'Arrastrá para reordenar la categoría; hacé clic para contraer' : undefined
          }
          type="button"
        >
          <Icon
            className={cx('shrink-0 transition-transform', collapsed && '-rotate-90')}
            name="chevron"
            size={12}
          />
          <span className="truncate">{group.name}</span>
        </button>
        {onCreateChannel && (
          <IconButton
            icon="plus"
            iconSize={16}
            label={`Crear canal en ${group.name}`}
            onClick={onCreateChannel}
          />
        )}
      </div>
      <div hidden={collapsed} id={listId}>
        <ul>{children}</ul>
        {isEmpty && <p className="px-3 pb-2 text-xs text-fg-faint">Todavía no hay canales.</p>}
      </div>
    </section>
  );
}
