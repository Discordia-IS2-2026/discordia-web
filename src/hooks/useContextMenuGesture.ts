import { useEffect, useRef } from 'react';
import type { KeyboardEvent, MouseEvent, TouchEvent } from 'react';

const LONG_PRESS_MS = 500;
/** Si el dedo se mueve más que esto, es un scroll y no un long press. */
const MOVE_TOLERANCE_PX = 10;

/**
 * Abre un menú contextual con click derecho, con la tecla Menú (o Shift+F10) y,
 * en pantallas táctiles, manteniendo apretado. Después de un long press el click
 * de soltar no llega (no navega ni alterna nada) y el menú nativo no aparece.
 * El elemento necesita `select-none [-webkit-touch-callout:none]` para que iOS no
 * muestre su propio menú del link.
 */
export function useContextMenuGesture<T extends HTMLElement>(
  onOpen: (x: number, y: number, origin: T) => void,
) {
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  });
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  // El gesto táctil ya abrió el menú: el click que sigue se descarta.
  const opened = useRef(false);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = null;
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    onContextMenu: (event: MouseEvent<T>) => {
      event.preventDefault();
      // Android dispara contextmenu al mantener apretado: cuenta como el long press.
      if (start.current) {
        cancel();
        opened.current = true;
      }
      open.current(event.clientX, event.clientY, event.currentTarget);
    },
    onKeyDown: (event: KeyboardEvent<T>) => {
      if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      open.current(bounds.left, bounds.bottom, event.currentTarget);
    },
    onTouchStart: (event: TouchEvent<T>) => {
      opened.current = false;
      cancel();
      if (event.touches.length !== 1) return;
      const { clientX, clientY } = event.touches[0];
      const origin = event.currentTarget;
      start.current = { x: clientX, y: clientY };
      timer.current = window.setTimeout(() => {
        timer.current = undefined;
        opened.current = true;
        open.current(clientX, clientY, origin);
      }, LONG_PRESS_MS);
    },
    onTouchMove: (event: TouchEvent<T>) => {
      const from = start.current;
      const touch = event.touches[0];
      if (
        from &&
        touch &&
        Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > MOVE_TOLERANCE_PX
      )
        cancel();
    },
    onTouchEnd: (event: TouchEvent<T>) => {
      cancel();
      // Sin los eventos de mouse de compatibilidad: ni click ni un mousedown que
      // cierre el menú recién abierto.
      if (opened.current) event.preventDefault();
    },
    onTouchCancel: cancel,
    onClickCapture: (event: MouseEvent<T>) => {
      if (!opened.current) return;
      opened.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
