import { useEffect, useState } from 'react';

import { ApiError, mediaApi, profileApi, updateCachedUserProfile, useAuth } from '@discordia/core';
import type { UserProfile } from '@discordia/core';

export interface ProfileDraft {
  name: string;
  bio: string;
  customStatus: string;
  customStatusEmoji: string | null;
  /** Archivo nuevo para el avatar, `null` para quitarlo, `undefined` para no tocarlo. */
  avatar?: File | null;
}

/**
 * Perfil propio (GET /users/me) y su edición: sube el avatar a media con una
 * URL prefirmada y después guarda todo en PUT /users/me. Al guardar actualiza
 * la caché de perfiles públicos y la sesión, para que se vea en toda la app.
 */
export function useMyProfile() {
  const { user, updateUser } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    profileApi
      .getMe()
      .then((data) => {
        if (active) setProfile(data);
      })
      // Sin perfil la vista se degrada con los datos de la sesión.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const save = async (draft: ProfileDraft) => {
    let avatarUrl = profile?.avatar_url ?? null;
    if (draft.avatar) {
      const presign = await mediaApi.presignAvatar({
        contentType: draft.avatar.type,
        sizeBytes: draft.avatar.size,
      });
      await mediaApi.uploadToPresignedUrl(presign, draft.avatar, draft.avatar.type);
      avatarUrl = presign.public_url;
    } else if (draft.avatar === null) {
      avatarUrl = null;
    }

    const updated = await profileApi.updateMe({
      name: draft.name.trim(),
      bio: draft.bio.trim() || null,
      avatar_url: avatarUrl,
      custom_status: draft.customStatus.trim() || null,
      custom_status_emoji: draft.customStatusEmoji,
    });
    setProfile(updated);
    // Las listas de miembros usan la caché de perfiles públicos (CA1/CA3).
    updateCachedUserProfile(updated.id, {
      name: updated.name,
      avatar_url: updated.avatar_url,
      custom_status: updated.custom_status ?? null,
      custom_status_emoji: updated.custom_status_emoji ?? null,
    });
    updateUser({ name: updated.name });
    return updated;
  };

  return { user, profile, save };
}

/** Mensaje para un error al guardar el perfil (validación del backend o subida). */
export const profileSaveErrorMessage = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : 'No pudimos completar la subida de la imagen. Revisa tu conexión con el almacenamiento.';
