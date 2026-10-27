/**
 * Estado personalizado: texto corto + emoji opcional (estilo Discord).
 *
 * El backend guarda el texto y el emoji por separado. Un estado puede tener
 * solo texto (`"Programando"`), solo emoji (`"💻"`) o ambos (`"💻 Programando"`).
 * Si los dos estan vacios el usuario no tiene estado (CA2).
 */
export interface CustomStatusLike {
  custom_status?: string | null;
  custom_status_emoji?: string | null;
}

/** `true` si hay texto o emoji para mostrar. */
export function hasCustomStatus(
  user: CustomStatusLike | null | undefined,
): boolean {
  if (!user) return false;
  return Boolean(user.custom_status?.trim() || user.custom_status_emoji?.trim());
}

/**
 * Devuelve el estado listo para renderizar: `"💻 Programando"`, `"💻"` o `""`.
 * El texto y el emoji se recortan y se separan con un solo espacio.
 */
export function formatCustomStatus(
  user: CustomStatusLike | null | undefined,
): string {
  if (!user) return '';
  const emoji = user.custom_status_emoji?.trim() ?? '';
  const text = user.custom_status?.trim() ?? '';
  return [emoji, text].filter(Boolean).join(' ');
}
