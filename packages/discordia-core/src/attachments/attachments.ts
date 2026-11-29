import { ApiError } from '../api/client';
import { mediaApi } from '../api/media';

import type { AttachmentRef } from '../types/message';

/**
 * Un archivo elegido para adjuntar, antes de subirlo. `body` es específico de
 * cada plataforma: el `File` en la web, un `Blob` con el MIME firmado en React
 * Native (ver avatarUpload.ts de mobile).
 */
export interface AttachmentFile {
  /** Id local, para quitarlo de la lista antes de enviar. */
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  body: unknown;
  /** URL local para la vista previa de una imagen (object URL o file://). */
  previewUrl?: string;
}

const MB = 1024 * 1024;

/** Mismas reglas que discordia-media y messaging para el purpose "attachment". */
export const ATTACHMENT_RULES = {
  types: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'application/zip',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'video/mp4',
    'video/webm',
    'video/quicktime',
  ] as readonly string[],
  /** Tope por archivo para quien no es Premium. */
  maxBytes: 10 * MB,
  /** Tope por archivo con Premium (es el tope absoluto). */
  premiumMaxBytes: 50 * MB,
  maxCount: 10,
} as const;

/** Lo que va en el `accept` de un input de archivos. */
export const ATTACHMENT_ACCEPT = ATTACHMENT_RULES.types.join(',');

const ALLOWED_LABEL =
  'imágenes JPG, PNG, WebP o GIF, videos MP4, WebM o MOV, y archivos PDF, TXT, ZIP, DOCX o XLSX';

export const isImageAttachment = (contentType: string): boolean => contentType.startsWith('image/');

export const isVideoAttachment = (contentType: string): boolean => contentType.startsWith('video/');

/** "2,4 MB", "830 KB", "120 B". */
export const formatFileSize = (bytes: number): string => {
  if (bytes >= MB) return `${(bytes / MB).toFixed(1).replace('.', ',').replace(',0', '')} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
};

/** Algunos sistemas informan "image/jpg"; media solo acepta "image/jpeg". */
export const normalizeAttachmentType = (contentType: string | null | undefined): string => {
  const type = (contentType ?? '').toLowerCase();
  return type === 'image/jpg' ? 'image/jpeg' : type;
};

const premiumHint = (): string =>
  ` Con Premium podés subir archivos de hasta ${formatFileSize(ATTACHMENT_RULES.premiumMaxBytes)}.`;

/** El archivo entra en el tope de Premium pero no en el estándar: con Premium se podría subir. */
export const attachmentNeedsPremium = (file: { sizeBytes: number }, isPremium: boolean): boolean =>
  !isPremium &&
  file.sizeBytes > ATTACHMENT_RULES.maxBytes &&
  file.sizeBytes <= ATTACHMENT_RULES.premiumMaxBytes;

/**
 * Motivo para no aceptar el archivo, o null si sirve (CA2 formato, CA3 tamaño: 10 MB, o
 * 50 MB con Premium). Se usa al elegirlo, antes de pedir nada al servidor.
 */
export const attachmentProblem = (
  file: { name: string; contentType: string; sizeBytes: number },
  isPremium = false,
): string | null => {
  if (!ATTACHMENT_RULES.types.includes(normalizeAttachmentType(file.contentType))) {
    return `No se puede adjuntar "${file.name}": solo se permiten ${ALLOWED_LABEL}.`;
  }
  const limit = isPremium ? ATTACHMENT_RULES.premiumMaxBytes : ATTACHMENT_RULES.maxBytes;
  if (file.sizeBytes > limit) {
    return `"${file.name}" pesa ${formatFileSize(file.sizeBytes)}: el máximo es ${formatFileSize(limit)} por archivo.${
      attachmentNeedsPremium(file, isPremium) ? premiumHint() : ''
    }`;
  }
  return null;
};

export const tooManyAttachmentsMessage = (): string =>
  `Podés adjuntar hasta ${ATTACHMENT_RULES.maxCount} archivos por mensaje.`;

/** Un adjunto que el servidor rechazó: reintentar el mismo archivo volvería a fallar. */
export class AttachmentRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttachmentRejectedError';
  }
}

const errorCode = (error: ApiError): string | null => {
  const nested = error.body?.error;
  if (typeof nested !== 'object' || nested === null) return null;
  const code = (nested as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
};

/**
 * Mensaje en castellano para un error de adjuntos de media (presign 422) o de
 * messaging (`unsupported_attachment_type`, `attachment_too_large`, ...), o null
 * si el error no es de adjuntos. `rejected` = no tiene sentido reintentar igual.
 */
export const attachmentErrorFromApi = (
  error: unknown,
): { message: string; rejected: boolean } | null => {
  if (!(error instanceof ApiError)) return null;
  const code = errorCode(error);
  switch (code) {
    case 'unsupported_attachment_type':
      return {
        message: `Formato no soportado: solo se permiten ${ALLOWED_LABEL}.`,
        rejected: true,
      };
    case 'attachment_too_large':
      return {
        message: `Un archivo supera el máximo de ${formatFileSize(ATTACHMENT_RULES.premiumMaxBytes)}.`,
        rejected: true,
      };
    case 'invalid_attachments':
      return { message: 'Los adjuntos del mensaje no son válidos.', rejected: true };
    case 'attachment_not_found':
      return { message: 'Un archivo no se terminó de subir. Probá de nuevo.', rejected: false };
    case 'media_unavailable':
    case 'attachments_unavailable':
      return { message: 'No se pueden enviar adjuntos en este momento.', rejected: false };
    default:
      break;
  }
  // 422 de media al pedir la URL de subida: detail ya es descriptivo, pero nombra
  // el purpose crudo ('attachment'); se reemplaza por un texto propio.
  const detail = error.body?.detail;
  if (error.status === 422 && typeof detail === 'string') {
    if (detail.startsWith('Formato no soportado')) {
      return {
        message: `Formato no soportado: solo se permiten ${ALLOWED_LABEL}.`,
        rejected: true,
      };
    }
    if (detail.includes('supera el máximo')) {
      // media informa el máximo de su plan ("... máximo de 10 MB ... Con Premium ... 50 MB").
      const limit = /máximo de (\d+) MB/.exec(detail)?.[1];
      return {
        message: `Un archivo supera el máximo de ${limit ?? 10} MB.${
          detail.includes('Con Premium') ? premiumHint() : ''
        }`,
        rejected: true,
      };
    }
  }
  return null;
};

/**
 * Sube un adjunto (presign + PUT) y devuelve la referencia para el mensaje.
 * Valida antes de pedir nada: un archivo inválido lanza AttachmentRejectedError.
 */
export const uploadAttachment = async (file: AttachmentFile): Promise<AttachmentRef> => {
  const contentType = normalizeAttachmentType(file.contentType);
  // Acá solo se frena lo que ningún plan permite (formato o más de 50 MB): el límite del
  // plan (10 MB, o 50 MB con Premium) lo avisa el composer al elegir y lo aplica media.
  const problem = attachmentProblem({ ...file, contentType }, true);
  if (problem) throw new AttachmentRejectedError(problem);
  let presign;
  try {
    presign = await mediaApi.presign('attachment', { contentType, sizeBytes: file.sizeBytes });
  } catch (error) {
    const known = attachmentErrorFromApi(error);
    if (known?.rejected) throw new AttachmentRejectedError(known.message);
    throw error;
  }
  try {
    await mediaApi.uploadToPresignedUrl(presign, file.body, contentType);
  } catch {
    throw new Error(`No se pudo subir "${file.name}". Revisá tu conexión e intentá de nuevo.`);
  }
  return { url: presign.public_url, name: file.name };
};

/**
 * Sube los adjuntos de un envío una sola vez: si el envío falla después de
 * subirlos, el reintento reusa las URLs (mismo clientMsgId) en vez de volver a subir.
 */
export const createAttachmentUploader = () => {
  const uploaded = new Map<string, AttachmentRef[]>();
  return {
    upload: async (
      clientMsgId: string,
      files: readonly AttachmentFile[],
    ): Promise<AttachmentRef[]> => {
      const cached = uploaded.get(clientMsgId);
      if (cached) return cached;
      const refs: AttachmentRef[] = [];
      for (const file of files) refs.push(await uploadAttachment(file));
      uploaded.set(clientMsgId, refs);
      return refs;
    },
    forget: (clientMsgId: string) => uploaded.delete(clientMsgId),
  };
};

/** Mensaje para un envío con adjuntos que falló, y si conviene ofrecer descartarlo. */
export const attachmentSendFailure = (
  error: unknown,
): { message: string; rejected: boolean } | null => {
  if (error instanceof AttachmentRejectedError) return { message: error.message, rejected: true };
  return attachmentErrorFromApi(error);
};
