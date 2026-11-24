/**
 * URLs clickeables en el texto de un mensaje, compartido por web y mobile.
 *
 * Mismo criterio que el backend (discordia-messaging/src/data/embeds.ts): una
 * URL `http(s)` termina en un espacio o en `<>`, y la puntuación final (". , ) ! ?")
 * es del texto. `<https://...>` también es un link, sin los `<>` (así se escribe
 * para que el mensaje no lleve vista previa).
 */

export type LinkPart = { type: 'text'; value: string } | { type: 'link'; url: string };

const URL_PATTERN = /<?https?:\/\/[^\s<>]+>?/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"\]]+$/;

const trimUrl = (raw: string): string => {
  let url = raw.replace(TRAILING_PUNCTUATION, '');
  // Un `)` final que no abre dentro de la URL es del texto: "(ver https://x.com/a)".
  while (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
    url = url.slice(0, -1).replace(TRAILING_PUNCTUATION, '');
  }
  return url;
};

const isHttpUrl = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/** Parte un texto plano en texto y links. Sin URLs, devuelve el texto tal cual. */
export const splitLinks = (value: string): LinkPart[] => {
  const parts: LinkPart[] = [];
  let lastIndex = 0;
  const pushText = (text: string) => {
    if (text.length === 0) return;
    const previous = parts[parts.length - 1];
    if (previous?.type === 'text') previous.value += text;
    else parts.push({ type: 'text', value: text });
  };

  for (const match of value.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const index = match.index ?? 0;
    const wrapped = raw.startsWith('<') && raw.endsWith('>');
    const inner = wrapped ? raw.slice(1, -1) : raw.replace(/^</, '').replace(/>$/, '');
    const url = wrapped ? inner : trimUrl(inner);
    if (!isHttpUrl(url)) continue;
    // Un `<` suelto antes de la URL queda como texto; lo que se recortó al final, también.
    const start = index + (raw.startsWith('<') && !wrapped ? 1 : 0);
    pushText(value.slice(lastIndex, start));
    parts.push({ type: 'link', url });
    lastIndex = wrapped ? index + raw.length : start + url.length;
  }
  pushText(value.slice(lastIndex));
  return parts.length > 0 ? parts : [{ type: 'text', value }];
};
