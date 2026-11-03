import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';

const GAP = 6;
const MARGIN = 8;

/**
 * Posición fija para un popover anclado a un elemento: abajo si entra, si no
 * arriba, y siempre dentro de la ventana. Se recalcula al desplazar o redimensionar.
 */
export function useAnchoredPosition(
  anchorRef: RefObject<HTMLElement | null>,
  open: boolean,
  size: { width: number; height: number },
  align: 'start' | 'end' = 'end',
) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const { width, height } = size;

  const update = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < height + GAP && rect.top > spaceBelow;
    const top = openUp ? Math.max(MARGIN, rect.top - height - GAP) : rect.bottom + GAP;
    const preferred = align === 'end' ? rect.right - width : rect.left;
    const left = Math.max(MARGIN, Math.min(preferred, window.innerWidth - width - MARGIN));
    setPosition({ top, left });
  }, [anchorRef, width, height, align]);

  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, update]);

  return position;
}
