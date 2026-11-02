import { useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { getUserErrorMessage } from '@discordia/core';
import type { Category, Channel } from '@discordia/core';

export interface DropHint {
  kind: 'channel' | 'category' | 'append';
  id: string | null;
  edge: 'before' | 'after';
  label: string;
}

interface UseSidebarReorderOptions {
  channels: Channel[];
  categories: Category[];
  enabled: boolean;
  onMoveChannel?: (channel: Channel, categoryId: string | null, position?: number) => Promise<void>;
  onMoveCategory?: (category: Category, position: number) => Promise<void>;
  /** Se movió un canal a esa categoría: el sidebar la despliega. */
  onExpand: (categoryId: string | null) => void;
}

/** Vista previa del arrastre: una etiqueta con el nombre en lugar de la fila entera. */
export function setDragPreview(event: DragEvent, label: string) {
  if (!event.dataTransfer.setDragImage) return;
  const preview = document.createElement('div');
  preview.className =
    'fixed -top-96 rounded-lg bg-surface-raised px-3 py-1.5 text-sm font-semibold text-fg shadow-xl';
  preview.textContent = label;
  document.body.appendChild(preview);
  event.dataTransfer.setDragImage(preview, 12, 16);
  setTimeout(() => preview.remove(), 0);
}

/**
 * Arrastrar canales (entre categorías o dentro de una) y categorías. El orden
 * se guarda en el backend; mientras, se muestra hacia dónde va a caer.
 */
export function useSidebarReorder({
  channels,
  categories,
  enabled,
  onMoveChannel,
  onMoveCategory,
  onExpand,
}: UseSidebarReorderOptions) {
  const [draggedChannel, setDraggedChannel] = useState<Channel | null>(null);
  const [draggedCategory, setDraggedCategory] = useState<Category | null>(null);
  const [dropCategoryId, setDropCategoryId] = useState<string | null | undefined>(undefined);
  const [dropHint, setDropHint] = useState<DropHint | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const movingRef = useRef(false);
  const canMove = Boolean(onMoveChannel) && enabled && !isMoving;
  const canMoveCategories = canMove && Boolean(onMoveCategory);

  const endDrag = () => {
    setDraggedChannel(null);
    setDraggedCategory(null);
    setDropCategoryId(undefined);
    setDropHint(null);
  };

  const commitMove = async (operation: () => Promise<void>, categoryId?: string | null) => {
    if (movingRef.current) return;
    endDrag();
    movingRef.current = true;
    setIsMoving(true);
    setMoveError(null);
    try {
      await operation();
      if (categoryId !== undefined) onExpand(categoryId);
    } catch (error) {
      setMoveError(getUserErrorMessage(error, 'No se pudo guardar el nuevo orden.'));
    } finally {
      movingRef.current = false;
      setIsMoving(false);
    }
  };

  const edgeOf = (event: DragEvent<HTMLElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientY >= bounds.top + bounds.height / 2 ? 'after' : 'before';
  };

  return {
    canMove,
    canMoveCategories,
    isDragging: Boolean(draggedChannel || draggedCategory),
    draggedChannel,
    draggedCategory,
    dropCategoryId,
    dropHint,
    isMoving,
    moveError,
    endDrag,
    clearHints: () => {
      setDropHint(null);
      setDropCategoryId(undefined);
    },
    startChannel: (channel: Channel) => {
      setDraggedCategory(null);
      setDraggedChannel(channel);
    },
    startCategory: (categoryId: string) => {
      setDraggedChannel(null);
      setDraggedCategory(categories.find((category) => category.id === categoryId) ?? null);
    },
    overChannel: (event: DragEvent<HTMLElement>, channel: Channel) => {
      if (!canMove || !draggedChannel) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      setDropCategoryId(undefined);
      if (draggedChannel.id === channel.id) {
        setDropHint(null);
        return;
      }
      const edge = edgeOf(event);
      setDropHint({
        kind: 'channel',
        id: channel.id,
        edge,
        label: `${edge === 'before' ? 'Antes de' : 'Después de'} #${channel.name}`,
      });
    },
    dropOnChannel: async (event: DragEvent<HTMLElement>, target: Channel) => {
      if (!canMove || !draggedChannel) return;
      event.preventDefault();
      event.stopPropagation();
      if (draggedChannel.id === target.id) {
        endDrag();
        return;
      }
      const source = draggedChannel;
      const after = edgeOf(event) === 'after';
      const position =
        target.position +
        (after ? 1 : 0) -
        (source.categoryId === target.categoryId && source.position < target.position ? 1 : 0);
      await commitMove(
        () => onMoveChannel!(source, target.categoryId, position),
        target.categoryId,
      );
    },
    overCategory: (event: DragEvent<HTMLElement>, group: { id: string | null; name: string }) => {
      if (!canMove || (!draggedChannel && !(draggedCategory && group.id && onMoveCategory))) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDropCategoryId(group.id);
      if (draggedCategory) {
        const target = categories.find((category) => category.id === group.id);
        if (!target || target.id === draggedCategory.id) {
          setDropHint(null);
          return;
        }
        const edge = draggedCategory.position < target.position ? 'after' : 'before';
        setDropHint({
          kind: 'category',
          id: target.id,
          edge,
          label: `${edge === 'before' ? 'Antes de' : 'Después de'} ${target.name}`,
        });
      } else {
        setDropHint({
          kind: 'append',
          id: group.id,
          edge: 'after',
          label: `Al final de ${group.name}`,
        });
      }
    },
    dropOnCategory: async (event: DragEvent<HTMLElement>, groupId: string | null) => {
      if (canMove && draggedCategory && groupId && onMoveCategory) {
        event.preventDefault();
        event.stopPropagation();
        const target = categories.find((category) => category.id === groupId)!;
        const source = draggedCategory;
        if (source.id !== target.id)
          await commitMove(() => onMoveCategory(source, target.position));
        return;
      }
      if (!canMove || !draggedChannel || movingRef.current) return;
      event.preventDefault();
      const channel = draggedChannel;
      const position = channels.filter(
        (item) => item.categoryId === groupId && item.id !== channel.id,
      ).length;
      await commitMove(() => onMoveChannel!(channel, groupId, position), groupId);
    },
  };
}

export type SidebarReorder = ReturnType<typeof useSidebarReorder>;
