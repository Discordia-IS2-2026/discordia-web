/** Tonos de degradado definidos en tokens.css (`tone-1` … `tone-8`). */
export const AVATAR_TONES = [
  'tone-1',
  'tone-2',
  'tone-3',
  'tone-4',
  'tone-5',
  'tone-6',
  'tone-7',
  'tone-8',
] as const;

export type AvatarTone = (typeof AVATAR_TONES)[number] | 'tone-brand' | 'tone-self';

/**
 * La API no trae colores para usuarios ni servidores: el tono sale de un hash
 * del id, así la misma persona tiene siempre el mismo color en toda la app.
 */
export function toneFor(id: string): AvatarTone {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

/** Iniciales para el avatar sin imagen: una letra, o dos si el nombre es corto (NC, GG). */
export function initialsOf(name: string, max = 1): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  // Un nombre que arranca con un símbolo o emoji ("🎨 Design Club") usa solo ese símbolo.
  const first = [...words[0]][0];
  if (!/[\p{L}\p{N}]/u.test(first)) return first;
  const letters =
    max > 1 && words.length > 1
      ? words.slice(0, max).map((word) => [...word][0])
      : [[...words[0]][0]];
  return letters.join('').toUpperCase();
}
