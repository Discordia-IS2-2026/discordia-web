/**
 * Markdown de los mensajes, compartido por web y mobile (el mismo subconjunto
 * que Discord):
 *
 * - `**negrita**`, `*cursiva*` o `_cursiva_`, `__subrayado__`, `~~tachado~~`
 * - `||spoiler||` (oculto hasta que se toca)
 * - `` `código` `` en línea y bloques ```` ```python ```` (con resaltado, ver `highlight.ts`)
 * - citas: `> ` al principio de una línea, o `>>> ` para todo lo que sigue
 * - `\*` escapa un carácter de formato
 *
 * Las menciones (`<@id>`), los emojis (`<:nombre:id>`) y las URLs no se parten
 * nunca: quedan enteros en un nodo `text`, y cada app los resuelve como hasta
 * ahora (chips, imágenes, links). Así `https://x.com/a_b_c` no se vuelve cursiva.
 */

export type MarkdownStyle = 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler';

export type MarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: MarkdownStyle; children: MarkdownInline[] };

export type MarkdownBlock =
  | { type: 'paragraph'; children: MarkdownInline[] }
  | { type: 'quote'; children: MarkdownInline[] }
  | { type: 'codeBlock'; language: string | null; code: string };

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
/** Menciones de usuario/rol, emojis personalizados y `<https://...>`. */
const ANGLE_TOKEN = new RegExp(
  `<(?:@&?${UUID}|a?:[A-Za-z0-9_]{2,32}:${UUID}|https?://[^\\s<>]+)>`,
  'y',
);
const BARE_URL = /https?:\/\/[^\s<>]+/y;
/** Lo que cierra una URL: puntuación, formato y `)` sin abrir quedan afuera. */
const URL_TAIL = /[.,;:!?'"\]*_~|`]+$/;
const ESCAPABLE = /[\\*_~|`>#\-[\]()<:@]/;

const urlLength = (raw: string): number => {
  let url = raw.replace(URL_TAIL, '');
  while (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
    url = url.slice(0, -1).replace(URL_TAIL, '');
  }
  return url.length;
};

/** Largo del token indivisible (mención, emoji, URL) que empieza en `index`, o 0. */
const atomicLength = (text: string, index: number): number => {
  if (text[index] === '<') {
    ANGLE_TOKEN.lastIndex = index;
    return ANGLE_TOKEN.exec(text)?.[0].length ?? 0;
  }
  if (text[index] === 'h' && !/[A-Za-z0-9]/.test(text[index - 1] ?? '')) {
    BARE_URL.lastIndex = index;
    const match = BARE_URL.exec(text);
    if (match) return urlLength(match[0]);
  }
  return 0;
};

/** Largo de un código en línea (`` `x` `` o ``` ``x`` ```) que empieza en `index`, o 0. */
const inlineCodeLength = (text: string, index: number): number => {
  const fence = text.startsWith('``', index) ? '``' : '`';
  const close = text.indexOf(fence, index + fence.length);
  if (close <= index + fence.length) return 0;
  return close + fence.length - index;
};

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);
const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

interface Delimiter {
  marker: string;
  style: MarkdownStyle;
}

// El orden importa: los dobles antes que los simples.
const DELIMITERS: Delimiter[] = [
  { marker: '||', style: 'spoiler' },
  { marker: '**', style: 'bold' },
  { marker: '__', style: 'underline' },
  { marker: '~~', style: 'strike' },
  { marker: '*', style: 'italic' },
  { marker: '_', style: 'italic' },
];

const runLength = (text: string, index: number, char: string): number => {
  let end = index;
  while (text[end] === char) end += 1;
  return end - index;
};

const canOpen = (text: string, index: number, { marker }: Delimiter): boolean => {
  const after = text[index + marker.length];
  if (after === undefined) return false;
  // `2 * 3 * 4` no es cursiva: la simple no abre antes de un espacio.
  if (marker.length === 1 && isSpace(after)) return false;
  // `snake_case` no es cursiva: el `_` simple necesita borde de palabra.
  if (marker === '_' && isWordChar(text[index - 1])) return false;
  return true;
};

/**
 * Dónde cierra `delimiter` abierto en `from` (índice del cierre), o -1. Salta
 * escapes, código en línea y tokens indivisibles, que no pueden contener el cierre.
 */
const findClosing = (text: string, from: number, delimiter: Delimiter): number => {
  const { marker } = delimiter;
  const char = marker[0]!;
  let index = from;
  while (index < text.length) {
    if (text[index] === '\\' && index + 1 < text.length) {
      index += 2;
      continue;
    }
    if (text[index] === '`') {
      const code = inlineCodeLength(text, index);
      if (code > 0) {
        index += code;
        continue;
      }
    }
    const atomic = atomicLength(text, index);
    if (atomic > 0) {
      index += atomic;
      continue;
    }
    if (text[index] !== char) {
      index += 1;
      continue;
    }
    const run = runLength(text, index, char);
    if (marker.length === 2) {
      // `***x***`: el `**` cierra con los dos últimos de la corrida.
      if (run >= 2 && index > from) return index + run - 2;
    } else if (run !== 2 && index > from && !isSpace(text[index - 1])) {
      // Un `**` adentro de una cursiva es una negrita anidada, no el cierre.
      const close = index + run - 1;
      if (char !== '_' || !isWordChar(text[close + 1])) return close;
    }
    index += run;
  }
  return -1;
};

const pushText = (nodes: MarkdownInline[], value: string) => {
  if (value.length === 0) return;
  const previous = nodes[nodes.length - 1];
  if (previous?.type === 'text') previous.value += value;
  else nodes.push({ type: 'text', value });
};

/** Formato en línea de un texto (sin bloques). */
export const parseMarkdownInline = (text: string): MarkdownInline[] => {
  const nodes: MarkdownInline[] = [];
  let index = 0;
  outer: while (index < text.length) {
    const char = text[index]!;

    if (char === '\\' && ESCAPABLE.test(text[index + 1] ?? '')) {
      pushText(nodes, text[index + 1]!);
      index += 2;
      continue;
    }

    const atomic = atomicLength(text, index);
    if (atomic > 0) {
      pushText(nodes, text.slice(index, index + atomic));
      index += atomic;
      continue;
    }

    if (char === '`') {
      const length = inlineCodeLength(text, index);
      if (length > 0) {
        const fence = text.startsWith('``', index) ? 2 : 1;
        nodes.push({ type: 'code', value: text.slice(index + fence, index + length - fence) });
        index += length;
        continue;
      }
      // Un `` ` `` sin cerrar es texto, con toda su corrida.
      const run = runLength(text, index, '`');
      pushText(nodes, text.slice(index, index + run));
      index += run;
      continue;
    }

    for (const delimiter of DELIMITERS) {
      if (!text.startsWith(delimiter.marker, index) || !canOpen(text, index, delimiter)) continue;
      const start = index + delimiter.marker.length;
      const close = findClosing(text, start, delimiter);
      if (close < 0) continue;
      nodes.push({
        type: delimiter.style,
        children: parseMarkdownInline(text.slice(start, close)),
      });
      index = close + delimiter.marker.length;
      continue outer;
    }

    pushText(nodes, char);
    index += 1;
  }
  return nodes;
};

const CODE_FENCE = /```(?:([A-Za-z0-9_+#.-]+)\n)?\n?([\s\S]*?)\n?```/g;

/** Las líneas de un texto sin bloques de código: párrafos y citas. */
const parseLines = (text: string, blocks: MarkdownBlock[]) => {
  const lines = text.split('\n');
  let paragraph: string[] = [];
  let quote: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'paragraph', children: parseMarkdownInline(paragraph.join('\n')) });
    }
    paragraph = [];
  };
  const flushQuote = () => {
    if (quote.length > 0)
      blocks.push({ type: 'quote', children: parseMarkdownInline(quote.join('\n')) });
    quote = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (line.startsWith('>>> ')) {
      flushParagraph();
      quote.push(line.slice(4), ...lines.slice(index + 1));
      break;
    }
    if (line.startsWith('> ') || line === '>') {
      flushParagraph();
      quote.push(line.slice(2));
    } else {
      flushQuote();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushQuote();
};

/**
 * Bloques de un mensaje: párrafos (con sus saltos de línea), citas y bloques de
 * código. Un bloque ```` ``` ```` sin cerrar es texto.
 */
export const parseMarkdown = (content: string): MarkdownBlock[] => {
  const blocks: MarkdownBlock[] = [];
  let lastIndex = 0;
  for (const match of content.matchAll(CODE_FENCE)) {
    const code = match[2] ?? '';
    const language = match[1]?.toLowerCase() ?? null;
    if (code.length === 0 && language === null) continue;
    const index = match.index ?? 0;
    // El salto de línea pegado al bloque lo da el bloque mismo.
    const before = content.slice(lastIndex, index).replace(/^\n/, '').replace(/\n$/, '');
    if (before.length > 0) parseLines(before, blocks);
    blocks.push({ type: 'codeBlock', language, code });
    lastIndex = index + match[0].length;
  }
  const rest = lastIndex > 0 ? content.slice(lastIndex).replace(/^\n/, '') : content;
  if (rest.length > 0 || blocks.length === 0) parseLines(rest, blocks);
  return blocks;
};

/** Texto plano de nodos en línea, sin marcas de formato. */
export const markdownInlineText = (nodes: readonly MarkdownInline[]): string =>
  nodes
    .map((node) => ('children' in node ? markdownInlineText(node.children) : node.value))
    .join('');

/** ¿El mensaje tiene algo de formato? Si no, se puede mostrar como texto plano. */
export const hasMarkdown = (blocks: readonly MarkdownBlock[]): boolean =>
  blocks.length !== 1 ||
  blocks[0]!.type !== 'paragraph' ||
  blocks[0]!.children.some((node) => node.type !== 'text');
