import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

/** Opt-in for ordinary modals only. A complete, stationary backdrop gesture is
 * required: releasing a drag or a click that started in the content never closes. */
export function useLightDismiss<T extends HTMLElement>(requestClose: () => void) {
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const completed = useRef(false);
  const outside = (event: PointerEvent<T> | MouseEvent<T>) => {
    if (event.target !== event.currentTarget) return false;
    if (event.currentTarget.tagName !== 'DIALOG') return true;
    // Native ::backdrop events are retargeted to the dialog. Its padding is
    // still content, so target equality alone is not sufficient.
    const bounds = event.currentTarget.getBoundingClientRect();
    return (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    );
  };
  return {
    onPointerDown: (event: PointerEvent<T>) => {
      completed.current = false;
      gesture.current =
        event.button === 0 && event.isPrimary !== false && outside(event)
          ? { id: event.pointerId, x: event.clientX, y: event.clientY }
          : null;
    },
    onPointerUp: (event: PointerEvent<T>) => {
      const start = gesture.current;
      completed.current =
        !!start &&
        start.id === event.pointerId &&
        outside(event) &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 6;
      gesture.current = null;
    },
    onPointerCancel: () => {
      gesture.current = null;
      completed.current = false;
    },
    onClick: (event: MouseEvent<T>) => {
      const dismiss = completed.current && outside(event);
      completed.current = false;
      gesture.current = null;
      if (dismiss && !event.defaultPrevented) requestClose();
    },
  };
}
