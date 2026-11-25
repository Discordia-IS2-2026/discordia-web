import type { Category, Channel } from '../types/server';

const byPosition = <T extends { position: number; id: string }>(first: T, second: T) =>
  first.position - second.position || first.id.localeCompare(second.id);

/**
 * Canal que se abre al entrar a un servidor: #general si existe; si no, el
 * primero del listado. Sigue el orden de la barra de canales (primero los sin
 * categoría, después cada categoría por posición) y solo considera canales de
 * texto: abrir uno de voz te uniría a la llamada.
 */
export function defaultServerChannel<T extends Channel>(
  channels: readonly T[],
  categories: readonly Category[],
): T | undefined {
  const groups = [null, ...[...categories].sort(byPosition).map((category) => category.id)];
  const known = new Set(groups);
  const ordered = groups.flatMap((categoryId) =>
    channels
      .filter(
        (channel) =>
          channel.type === 'TEXT' &&
          // Un canal de una categoría que todavía no llegó va con los sin categoría.
          (channel.categoryId && known.has(channel.categoryId) ? channel.categoryId : null) ===
            categoryId,
      )
      .sort(byPosition),
  );
  return ordered.find((channel) => channel.name.trim().toLowerCase() === 'general') ?? ordered[0];
}
