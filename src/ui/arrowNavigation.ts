import type { KeyboardEvent } from 'react';

/**
 * Flechas arriba/abajo, Inicio y Fin mueven el foco entre los elementos de una
 * lista vertical (servidores del rail, canales). Solo actúa si el foco ya está
 * en uno de ellos, así no interfiere con campos ni menús de adentro.
 */
export function handleArrowNavigation(event: KeyboardEvent<HTMLElement>, itemSelector: string) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(itemSelector)].filter(
    (item) => !item.matches(':disabled') && !item.closest('[hidden]'),
  );
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index === -1) return;
  event.preventDefault();
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}
