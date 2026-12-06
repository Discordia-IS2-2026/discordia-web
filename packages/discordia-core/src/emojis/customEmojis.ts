import { ApiError } from '../api/client';
import { mediaApi, MediaUploadRejectedError, type RemoteFileInput } from '../api/media';
import { serversApi } from '../api/servers';
import type { ServerEmoji } from '../types/server';

/**
 * Emojis personalizados de servidores, compartido por web y mobile.
 *
 * En mensajes y reacciones viajan como `<:nombre:id>` (estático) o
 * `<a:nombre:id>` (animado), el mismo formato que valida discordia-messaging.
 */

const UUID_SOURCE = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const TOKEN_SOURCE = `<(a?):([A-Za-z0-9_]{2,32}):(${UUID_SOURCE})>`;

/** Reglas de la carga: las mismas que aplican media (purpose `emoji`) y servers. */
export const EMOJI_RULES = Object.freeze({
  types: Object.freeze(['image/png', 'image/webp', 'image/gif']) as readonly string[],
  maxBytes: 5 * 1024 * 1024,
  nameMinLength: 2,
  nameMaxLength: 32,
});

const NAME_RE = /^[A-Za-z0-9_]{2,32}$/;

export interface CustomEmojiToken {
  id: string;
  name: string;
  animated: boolean;
}

export type EmojiTextSegment =
  { type: 'text'; value: string } | { type: 'emoji'; id: string; name: string; animated: boolean };

export const formatCustomEmojiToken = (emoji: CustomEmojiToken): string =>
  `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;

/** El emoji personalizado de una reacción, o null si es un emoji Unicode. */
export const parseCustomEmojiToken = (value: string): CustomEmojiToken | null => {
  const match = new RegExp(`^${TOKEN_SOURCE}$`).exec(value);
  return match
    ? { animated: match[1] === 'a', name: match[2]!, id: match[3]!.toLowerCase() }
    : null;
};

/** Parte un texto en texto plano y emojis personalizados. */
export const splitCustomEmojiText = (value: string): EmojiTextSegment[] => {
  const segments: EmojiTextSegment[] = [];
  let lastIndex = 0;
  for (const match of value.matchAll(new RegExp(TOKEN_SOURCE, 'g'))) {
    const index = match.index ?? 0;
    if (index > lastIndex) segments.push({ type: 'text', value: value.slice(lastIndex, index) });
    segments.push({
      type: 'emoji',
      animated: match[1] === 'a',
      name: match[2]!,
      id: match[3]!.toLowerCase(),
    });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < value.length) segments.push({ type: 'text', value: value.slice(lastIndex) });
  return segments;
};

/** Ids distintos de los emojis personalizados del texto. */
export const extractCustomEmojiIds = (value: string): string[] => [
  ...new Set(
    [...value.matchAll(new RegExp(TOKEN_SOURCE, 'g'))].map((match) => match[3]!.toLowerCase()),
  ),
];

/**
 * Texto para mostrar donde no se dibujan imágenes (vista previa de una respuesta,
 * notificaciones): `<:party_blob:id>` → `:party_blob:`.
 */
export const customEmojisAsText = (value: string): string =>
  value.replace(new RegExp(TOKEN_SOURCE, 'g'), (_token, _a, name: string) => `:${name}:`);

/** Motivo para mostrar si el nombre no sirve, o null. */
export const emojiNameProblem = (
  name: string,
  current: readonly { name: string }[] = [],
): string | null => {
  if (name.length < EMOJI_RULES.nameMinLength)
    return 'El nombre tiene que tener al menos 2 caracteres.';
  if (name.length > EMOJI_RULES.nameMaxLength) return 'El nombre puede tener hasta 32 caracteres.';
  if (!NAME_RE.test(name)) return 'Usá solo letras sin tildes, números o guiones bajos (_).';
  const key = name.toLowerCase();
  if (current.some((emoji) => emoji.name.toLowerCase() === key)) {
    return 'Ya hay un emoji con ese nombre en el servidor.';
  }
  return null;
};

/** Motivo para mostrar si el archivo no sirve (CA2), o null. Sin request. */
export const emojiFileProblem = (file: RemoteFileInput): string | null => {
  if (!EMOJI_RULES.types.includes(file.contentType)) {
    return 'El emoji tiene que ser una imagen PNG, WebP o GIF.';
  }
  if (file.sizeBytes > EMOJI_RULES.maxBytes) return 'El emoji puede pesar hasta 5 MB.';
  return null;
};

/**
 * Nombre sugerido a partir del nombre del archivo: `Party Blob!.png` → `Party_Blob`.
 */
export const suggestEmojiName = (filename: string): string => {
  const base = filename.replace(/\.[^.]*$/, '');
  const cleaned = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, EMOJI_RULES.nameMaxLength);
  return cleaned.length >= EMOJI_RULES.nameMinLength ? cleaned : 'emoji';
};

/** El servidor ya no tiene lugar: no hace falta subir el archivo para saberlo. */
export const emojiCapacityProblem = (used: number, capacity: number): string | null =>
  used >= capacity
    ? `El servidor ya tiene ${capacity} emojis, el máximo. Eliminá alguno para cargar otro.`
    : null;

/** Error de una carga o eliminación traducido para el usuario. */
export const emojiErrorMessage = (error: unknown): string => {
  if (error instanceof MediaUploadRejectedError) return error.message;
  if (error instanceof ApiError) {
    const body = (error.body ?? {}) as { code?: unknown; error?: { code?: unknown } };
    const code = typeof body.code === 'string' ? body.code : body.error?.code;
    if (code === 'emoji_name_taken') return 'Ya hay un emoji con ese nombre en el servidor.';
    if (code === 'emoji_capacity_reached') {
      return 'El servidor no tiene más lugar para emojis. Eliminá alguno para cargar otro.';
    }
    if (code === 'emoji_invalid_file') {
      return 'El archivo no es válido: tiene que ser PNG, WebP o GIF de hasta 5 MB.';
    }
    if (code === 'unknown_emoji') return 'Ese emoji ya no está disponible.';
    if (code === 'premium_required')
      return 'Necesitás Premium para usar emojis de otros servidores o en mensajes directos.';
    if (code === 'premium_verification_unavailable')
      return 'No pudimos comprobar Premium. Intentá de nuevo en unos segundos.';
    if (error.status === 422)
      return 'El archivo no es válido: tiene que ser PNG, WebP o GIF de hasta 5 MB.';
    if (error.status === 403)
      return 'No tenés permiso para administrar los emojis de este servidor.';
    if (error.status === 404) return 'Ese emoji ya no existe.';
    if (error.status === 400) return 'El nombre no es válido.';
  }
  return 'No se pudo completar la operación. Probá de nuevo.';
};

/**
 * CA1: valida en el cliente (formato, tamaño, nombre y capacidad), pide el
 * presign a media (que vuelve a validar antes de subir nada), sube el archivo y
 * lo registra en servers, que lo valida contra el archivo real.
 */
export const uploadServerEmoji = async (
  serverId: string,
  name: string,
  file: RemoteFileInput,
  body: unknown,
  current?: { emojis: readonly ServerEmoji[]; capacity: number },
): Promise<ServerEmoji> => {
  const problem =
    emojiFileProblem(file) ??
    emojiNameProblem(name, current?.emojis) ??
    (current ? emojiCapacityProblem(current.emojis.length, current.capacity) : null);
  if (problem) throw new MediaUploadRejectedError(problem);
  const presigned = await mediaApi.presign('emoji', file);
  await mediaApi.uploadToPresignedUrl(presigned, body, file.contentType);
  return serversApi.createEmoji(serverId, name, presigned.object_key);
};
