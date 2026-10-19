// Genera `src/components/messaging/emojiData.ts` a partir del catálogo de
// emojibase (Unicode 15, etiquetas en es-ES). Se descarga la fuente, así que
// requiere conexión. Uso:
//
//   node scripts/generate-emoji-data.mjs
//
// El archivo generado no se edita a mano.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const SOURCE_URL = 'https://cdn.jsdelivr.net/npm/emojibase-data@15.3.2/es/data.json';
const OUTPUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/components/messaging/emojiData.ts',
);

// Grupos de emojibase que mostramos en el selector. Los "componentes" (tonos de
// piel, pelos, indicadores regionales sueltos) se excluyen a propósito.
const GROUP_KEYS = {
  0: 'smileys',
  1: 'people',
  3: 'nature',
  4: 'food',
  5: 'travel',
  6: 'activities',
  7: 'objects',
  8: 'symbols',
  9: 'flags',
};

const ORDER = [
  'smileys',
  'people',
  'nature',
  'food',
  'activities',
  'travel',
  'objects',
  'symbols',
  'flags',
];

const response = await fetch(SOURCE_URL);
if (!response.ok) {
  throw new Error(`No se pudo descargar ${SOURCE_URL}: ${response.status}`);
}
const source = await response.json();

const rows = [];
for (const entry of source) {
  const group = GROUP_KEYS[entry.group];
  if (!group || !entry.emoji) continue;
  rows.push({
    emoji: entry.emoji,
    label: (entry.label ?? '').trim(),
    keywords: (entry.tags ?? [])
      .map((tag) => String(tag).trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 8)
      .join(' '),
    group,
    order: entry.order ?? 0,
  });
}

rows.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.order - b.order);

const esc = (value) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

const header = `// GENERADO automáticamente por scripts/generate-emoji-data.mjs a partir de
// emojibase-data (Unicode 15, etiquetas en es-ES). No editar a mano.

export type EmojiGroupKey =
  | 'smileys'
  | 'people'
  | 'nature'
  | 'food'
  | 'activities'
  | 'travel'
  | 'objects'
  | 'symbols'
  | 'flags';

export interface EmojiCategory {
  key: EmojiGroupKey;
  label: string;
  /** Emoji usado como icono de la pestaña de categoría. */
  icon: string;
}

export interface EmojiEntry {
  emoji: string;
  label: string;
  /** Palabras clave separadas por espacios, para el buscador. */
  keywords: string;
  group: EmojiGroupKey;
}

/** Pestañas de categoría, en el mismo orden que muestra Discord. */
export const EMOJI_CATEGORIES: EmojiCategory[] = [
  { key: 'smileys', label: 'Emoticonos y emoción', icon: '😀' },
  { key: 'people', label: 'Personas y cuerpo', icon: '👋' },
  { key: 'nature', label: 'Animales y naturaleza', icon: '🐻' },
  { key: 'food', label: 'Comida y bebida', icon: '🍔' },
  { key: 'activities', label: 'Actividades', icon: '⚽' },
  { key: 'travel', label: 'Viajes y lugares', icon: '🚗' },
  { key: 'objects', label: 'Objetos', icon: '💡' },
  { key: 'symbols', label: 'Símbolos', icon: '❤️' },
  { key: 'flags', label: 'Banderas', icon: '🏁' },
];

/** Crea una entrada tipada (evita que TypeScript infiera una unión gigantesca). */
const entry = (
  emoji: string,
  label: string,
  keywords: string,
  group: EmojiGroupKey,
): EmojiEntry => ({ emoji, label, keywords, group });

export const EMOJIS: EmojiEntry[] = [`;

const body = rows
  .map(
    (row) =>
      `  entry('${esc(row.emoji)}', '${esc(row.label)}', '${esc(row.keywords)}', '${row.group}'),`,
  )
  .join('\n');

writeFileSync(OUTPUT, `${header}\n${body}\n];\n`);

console.log(`Escritos ${rows.length} emojis en ${OUTPUT}`);
