import { apiClient } from './client';
import { getStoredSession } from '../contexts/authStorage';
import type { PresignRequest, PresignResponse } from '../types/media';

export const mediaApi = {
  presignAvatar: (file: File) => {
    const session = getStoredSession();
    if (!session) {
      throw new Error('No hay una sesion activa.');
    }

    const payload: PresignRequest = {
      purpose: 'avatar',
      content_type: file.type,
      size_bytes: file.size,
    };

    return apiClient.post<PresignResponse>('/media/presign', payload, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  },

  uploadToPresignedUrl: async (presign: PresignResponse, file: File): Promise<void> => {
    const response = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });

    if (!response.ok) {
      throw new Error('No se pudo subir la imagen al storage.');
    }
  },
};
