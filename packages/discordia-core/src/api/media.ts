import { getStoredSession } from '../auth/authStorage';

import { apiClient } from './client';

import type { PresignRequest, PresignResponse } from '../types/media';

export interface RemoteFileInput {
  contentType: string;
  sizeBytes: number;
}

export const mediaApi = {
  presignAvatar: (file: RemoteFileInput) => {
    const session = getStoredSession();
    if (!session) {
      throw new Error('No hay una sesión activa.');
    }

    const payload: PresignRequest = {
      purpose: 'avatar',
      content_type: file.contentType,
      size_bytes: file.sizeBytes,
    };

    return apiClient.post<PresignResponse>('/media/presign', payload, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  },

  /**
   * Sube el archivo al URL prefirmado. `body` es específico de cada plataforma:
   * un `File`/`Blob` en la web, un objeto `{ uri, type, name }` en React Native.
   */
  uploadToPresignedUrl: async (
    presign: PresignResponse,
    body: unknown,
    contentType: string,
  ): Promise<void> => {
    const response = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: body as BodyInit,
    });

    if (!response.ok) {
      throw new Error('No se pudo subir la imagen al almacenamiento.');
    }
  },
};