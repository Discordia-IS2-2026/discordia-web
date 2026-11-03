import { useSyncExternalStore } from 'react';

/**
 * Si la media query coincide. Sin matchMedia (tests en jsdom) se asume el
 * valor por defecto, que para los breakpoints de escritorio es true.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback),
    () => fallback,
  );
}

/** Mismo corte que `md` de Tailwind. */
export const DESKTOP_QUERY = '(min-width: 768px)';
