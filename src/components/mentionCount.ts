/** Tope visible de los badges de menciones: más que eso se muestra "99+". */
export const MAX_VISIBLE_MENTIONS = 99;

export function formatMentionCount(count: number, max = MAX_VISIBLE_MENTIONS): string {
  return count > max ? `${max}+` : String(count);
}

/** Texto accesible: "1 mención", "3 menciones". */
export function mentionCountLabel(count: number): string {
  return count === 1 ? '1 mención' : `${count} menciones`;
}
