import { getStoredSession } from '../auth/authStorage';

import { apiClient } from './client';

import type { MediaPurpose, PresignRequest, PresignResponse } from '../types/media';

export interface RemoteFileInput {
  contentType: string;
  sizeBytes: number;
}

/** Purposes de imagen que suben los clientes, con las mismas reglas que discordia-media (config.py). */
export type ImagePurpose = Extract<MediaPurpose, 'avatar' | 'server_icon' | 'server_banner'>;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const MEDIA_IMAGE_RULES: Readonly<
  Record<ImagePurpose, { types: readonly string[]; maxBytes: number }>
> = {
  avatar: { types: IMAGE_TYPES, maxBytes: 5 * 1024 * 1024 },
  server_icon: { types: IMAGE_TYPES, maxBytes: 5 * 1024 * 1024 },
  server_banner: { types: IMAGE_TYPES, maxBytes: 5 * 1024 * 1024 },
};

/**
 * Motivo por el que media rechazaría el archivo, con su mismo mensaje (422), o null
 * si sirve. Se usa antes de subir para avisar sin hacer el request.
 */
export function mediaUploadProblem(purpose: ImagePurpose, file: RemoteFileInput): string | null {
  const { types, maxBytes } = MEDIA_IMAGE_RULES[purpose];
  if (!types.includes(file.contentType)) {
    return `Formato no soportado para '${purpose}'. Permitidos: ${[...types].sort().join(', ')}`;
  }
  if (file.sizeBytes > maxBytes) {
    return `El archivo supera el máximo de ${Math.floor(maxBytes / (1024 * 1024))} MB permitido para '${purpose}'`;
  }
  return null;
}

const presign = (purpose: MediaPurpose, file: RemoteFileInput) => {
  const session = getStoredSession();
  if (!session) {
    throw new Error('No hay una sesión activa.');
  }

  const payload: PresignRequest = {
    purpose,
    content_type: file.contentType,
    size_bytes: file.sizeBytes,
  };

  return apiClient.post<PresignResponse>('/media/presign', payload, {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
};

/**
 * Sube el archivo al URL prefirmado. `body` es específico de cada plataforma:
 * un `File`/`Blob` en la web, un `Blob` con el MIME firmado en React Native.
 */
const uploadToPresignedUrl = async (
  presignResponse: PresignResponse,
  body: unknown,
  contentType: string,
): Promise<void> => {
  const response = await fetch(presignResponse.upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: body as BodyInit,
  });

  if (!response.ok) {
    throw new Error('No se pudo subir la imagen al almacenamiento.');
  }
};

export const mediaApi = {
  presign,

  presignAvatar: (file: RemoteFileInput) => presign('avatar', file),

  uploadToPresignedUrl,

  /**
   * Presign + PUT de una imagen y devuelve la `public_url` para guardarla (avatar,
   * ícono o banner del servidor). Valida formato y tamaño antes de pedir nada.
   */
  uploadImage: async (
    purpose: ImagePurpose,
    file: RemoteFileInput,
    body: unknown,
  ): Promise<string> => {
    const problem = mediaUploadProblem(purpose, file);
    if (problem) throw new MediaUploadRejectedError(problem);
    const response = await presign(purpose, file);
    await uploadToPresignedUrl(response, body, file.contentType);
    return response.public_url;
  },
};

/** El archivo no cumple las reglas de media: se rechazó en el cliente, sin request. */
export class MediaUploadRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaUploadRejectedError';
  }
}
