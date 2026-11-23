import { ApiError, apiClient } from '../api/client';
import { getAuthHeaders } from '../api/authHeaders';
import type { Gif, GifPage, MessageAttachment } from '../types/message';

/** GIFs por página del picker. */
export const GIF_PAGE_SIZE = 24;

const pageQuery = (params: Record<string, string>, offset: number, limit: number) =>
  new URLSearchParams({ ...params, limit: String(limit), offset: String(offset) }).toString();

/** Búsqueda de GIFs (GIPHY, vía messaging). */
export const gifsApi = {
  trending: (offset = 0, signal?: AbortSignal, limit = GIF_PAGE_SIZE) =>
    apiClient.get<GifPage>(`/gifs/trending?${pageQuery({}, offset, limit)}`, {
      headers: getAuthHeaders(),
      signal,
    }),
  search: (q: string, offset = 0, signal?: AbortSignal, limit = GIF_PAGE_SIZE) =>
    apiClient.get<GifPage>(`/gifs/search?${pageQuery({ q: q.trim() }, offset, limit)}`, {
      headers: getAuthHeaders(),
      signal,
    }),
};

/** El adjunto es un GIF de GIPHY (se muestra en loop, sin controles ni descarga). */
export const isGifAttachment = (attachment: MessageAttachment): boolean =>
  attachment.kind === 'gif';

/**
 * Texto corto para un mensaje sin texto propio (cita de una respuesta, fijados):
 * un mensaje así solo puede tener un GIF o archivos, porque messaging no acepta
 * mensajes vacíos. Sin adjuntos conocidos (p. ej. solo la cita del backend)
 * dice "Archivo adjunto".
 */
export const attachmentsLabel = (attachments: readonly MessageAttachment[] | undefined): string => {
  const items = attachments ?? [];
  if (items.some(isGifAttachment)) return 'GIF';
  return items.length > 1 ? 'Archivos adjuntos' : 'Archivo adjunto';
};

/**
 * Adjunto "provisorio" para mostrar un GIF mientras se envía, con la misma
 * forma que el que devuelve messaging.
 */
export const gifAsAttachment = (gif: Gif): MessageAttachment => ({
  kind: 'gif',
  provider: 'giphy',
  providerId: gif.id,
  url: gif.url,
  name: gif.title,
  contentType: 'video/mp4',
  sizeBytes: gif.sizeBytes,
  stillUrl: gif.stillUrl,
  gifUrl: gif.gifUrl,
  width: gif.width,
  height: gif.height,
});

const errorCode = (error: ApiError): string | null => {
  const nested = error.body?.error;
  if (typeof nested !== 'object' || nested === null) return null;
  const code = (nested as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
};

/**
 * Mensaje en castellano para un error de GIFs (búsqueda o envío), o null si no
 * es de GIFs. `rejected` = reintentar el mismo GIF volvería a fallar.
 */
export const gifErrorFromApi = (error: unknown): { message: string; rejected: boolean } | null => {
  if (!(error instanceof ApiError)) return null;
  switch (errorCode(error)) {
    case 'gif_not_found':
      return { message: 'Ese GIF ya no está disponible.', rejected: true };
    case 'invalid_gif':
      return { message: 'El GIF no es válido.', rejected: true };
    case 'gifs_unavailable':
      return { message: 'Los GIFs no están disponibles.', rejected: false };
    case 'giphy_unavailable':
      return { message: 'No se pudo conectar con GIPHY. Probá de nuevo.', rejected: false };
    default:
      return error.status === 429
        ? { message: 'Demasiadas búsquedas de GIFs. Esperá un momento.', rejected: false }
        : null;
  }
};
