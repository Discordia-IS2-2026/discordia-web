import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { mediaApi } from '@discordia/core';
import { profileApi } from '@discordia/core';
import { ApiError } from '@discordia/core';
import { useAuth } from '@discordia/core';
import type { UserProfile } from '@discordia/core';
import { PushNotificationsToggle } from './PushNotificationsToggle';

function formatJoinDate(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
}

export function UserProfileMenu() {
  const { user, updateUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsEditing(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setIsEditing(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (!user || profile || isLoadingProfile) return;

    setIsLoadingProfile(true);
    profileApi
      .getMe()
      .then((data) => {
        setProfile(data);
        setName(data.name);
        setBio(data.bio ?? '');
      })
      .catch(() => {
        setName(user.name);
      })
      .finally(() => setIsLoadingProfile(false));
  }, [user, profile, isLoadingProfile]);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [profile?.avatar_url]);

  if (!user) {
    return null;
  }

  const currentAvatarUrl = avatarRemoved ? null : (avatarPreview ?? profile?.avatar_url ?? null);

  function handleAvatarPick() {
    fileInputRef.current?.click();
  }

  function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setAvatarFile(file);
    setAvatarRemoved(false);
    setAvatarPreview(file ? URL.createObjectURL(file) : null);
  }

  function handleRemoveAvatar(event: React.MouseEvent) {
    event.stopPropagation();
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarRemoved(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      let avatar_url: string | null | undefined = undefined; // undefined = no tocar

      if (avatarFile) {
        const presign = await mediaApi.presignAvatar({
          contentType: avatarFile.type,
          sizeBytes: avatarFile.size,
        });
        await mediaApi.uploadToPresignedUrl(presign, avatarFile, avatarFile.type);
        avatar_url = presign.public_url;
      } else if (avatarRemoved) {
        avatar_url = null;
      }

      const updated = await profileApi.updateMe({
        name: name.trim(),
        bio: bio.trim() || null,
        avatar_url: avatar_url === undefined ? (profile?.avatar_url ?? null) : avatar_url,
      });

      setProfile(updated);
      updateUser({ name: updated.name });
      setAvatarFile(null);
      setAvatarPreview(null);
      setAvatarRemoved(false);
      setIsEditing(false);
    } catch (caughtError) {
      setError(
        caughtError instanceof ApiError
          ? caughtError.message
          : 'No pudimos completar la subida de la imagen. Revisa tu conexión con el almacenamiento.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const initial = user.name.charAt(0).toUpperCase();

  return (
    <div className="user-profile-menu" ref={containerRef}>
      <button
        aria-expanded={isOpen}
        aria-label="Tu perfil"
        className="user-profile-trigger"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        {profile?.avatar_url && !avatarLoadFailed ? (
          <img
            alt={`Avatar de ${user.name}`}
            className="user-profile-avatar-img"
            onError={() => setAvatarLoadFailed(true)}
            src={profile.avatar_url}
          />
        ) : (
          <span aria-hidden="true" className="user-profile-avatar">
            {initial}
          </span>
        )}
        <span className="user-profile-trigger-text">
          <strong>{user.name}</strong>
          <span className="user-profile-trigger-email">{user.email}</span>
        </span>
      </button>

      {isOpen && (
        <div className="user-profile-popover" role="dialog">
          {!isEditing ? (
            <>
              <div className="user-profile-popover-header">
                {currentAvatarUrl ? (
                  <img alt={`Avatar de ${user.name}`} className="user-profile-avatar-lg-img" src={currentAvatarUrl} />
                ) : (
                  <span aria-hidden="true" className="user-profile-avatar user-profile-avatar-lg">
                    {initial}
                  </span>
                )}
                <div>
                  <p className="user-profile-popover-name">{user.name}</p>
                  <p className="user-profile-popover-email">{user.email}</p>
                  <p className="user-profile-popover-joined">
                    Registrado en {formatJoinDate(profile?.created_at ?? user.created_at)}
                  </p>
                  {profile?.bio && <p className="user-profile-popover-bio">{profile.bio}</p>}
                </div>
              </div>
              <button className="user-profile-edit-button" onClick={() => setIsEditing(true)} type="button">
                Editar perfil
              </button>
              <PushNotificationsToggle />
            </>
          ) : (
            <form className="user-profile-edit-form" onSubmit={handleSubmit}>
              <div className="user-profile-avatar-editor">
                <button
                  aria-label="Cambiar avatar"
                  className="user-profile-avatar-button"
                  onClick={handleAvatarPick}
                  type="button"
                >
                  {currentAvatarUrl ? (
                    <img alt={`Avatar de ${user.name}`} className="user-profile-avatar-lg-img" src={currentAvatarUrl} />
                  ) : (
                    <span aria-hidden="true" className="user-profile-avatar user-profile-avatar-lg">
                      {initial}
                    </span>
                  )}
                  <span aria-hidden="true" className="user-profile-avatar-camera">
                    📷
                  </span>
                </button>
                {currentAvatarUrl && (
                  <button
                    aria-label="Quitar avatar"
                    className="user-profile-avatar-remove"
                    onClick={handleRemoveAvatar}
                    type="button"
                  >
                    ×
                  </button>
                )}
                <input
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={handleAvatarChange}
                  ref={fileInputRef}
                  type="file"
                />
              </div>

              <label htmlFor="menu-name">Nombre</label>
              <input id="menu-name" onChange={(e) => setName(e.target.value)} required type="text" value={name} />

              <label htmlFor="menu-bio">Descripción</label>
              <textarea id="menu-bio" maxLength={190} onChange={(e) => setBio(e.target.value)} rows={2} value={bio} />

              {error && (
                <span className="form-error" role="alert">
                  {error}
                </span>
              )}

              <div className="user-profile-edit-actions">
                <button disabled={isSubmitting} type="submit">
                  {isSubmitting ? 'Guardando...' : 'Guardar'}
                </button>
                <button disabled={isSubmitting} onClick={() => setIsEditing(false)} type="button">
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
