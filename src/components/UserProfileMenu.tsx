import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { mediaApi } from '@discordia/core';
import { profileApi } from '@discordia/core';
import { ApiError } from '@discordia/core';
import { useAuth } from '@discordia/core';
import { usePresenceControls } from '@discordia/core';
import { updateCachedUserProfile } from '@discordia/core';
import type { PresenceChoice, UserProfile } from '@discordia/core';
import { PushNotificationsToggle } from './PushNotificationsToggle';

function formatJoinDate(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
}

// CA3: la elección manual. `auto` = en línea / ausente según la actividad.
const STATUS_OPTIONS: { value: PresenceChoice; label: string; dot: string }[] = [
  { value: 'auto', label: 'En línea', dot: 'online' },
  { value: 'dnd', label: 'No molestar', dot: 'dnd' },
  { value: 'invisible', label: 'Invisible', dot: 'offline' },
];

export function UserProfileMenu() {
  const { user, updateUser } = useAuth();
  const { choice, setChoice } = usePresenceControls();
  const [isOpen, setIsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [customStatus, setCustomStatus] = useState('');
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
    if (!user) return;
    let active = true;

    profileApi
      .getMe()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setName(data.name);
        setBio(data.bio ?? '');
        setCustomStatus(data.custom_status ?? '');
      })
      .catch(() => {
        if (active) setName(user.name);
      });
    return () => {
      active = false;
    };
  }, [user]);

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

      const custom_status = customStatus.trim() || null;
      const updated = await profileApi.updateMe({
        name: name.trim(),
        bio: bio.trim() || null,
        avatar_url: avatar_url === undefined ? (profile?.avatar_url ?? null) : avatar_url,
        custom_status,
      });

      setProfile(updated);
      // Las listas de miembros usan la cache de perfiles publicos: si el usuario
      // ya estaba cacheado, se actualiza en el acto (CA1/CA3).
      updateCachedUserProfile(updated.id, {
        name: updated.name,
        avatar_url: updated.avatar_url,
        custom_status: updated.custom_status ?? null,
      });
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

  function startEditing() {
    setName(profile?.name ?? user?.name ?? '');
    setBio(profile?.bio ?? '');
    setCustomStatus(profile?.custom_status ?? '');
    setError(null);
    setIsEditing(true);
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
                  {profile?.custom_status ? (
                    <p className="user-profile-popover-status">
                      {profile.custom_status}
                    </p>
                  ) : null}
                  <p className="user-profile-popover-email">{user.email}</p>
                  <p className="user-profile-popover-joined">
                    Registrado en {formatJoinDate(profile?.created_at ?? user.created_at)}
                  </p>
                  {profile?.bio && <p className="user-profile-popover-bio">{profile.bio}</p>}
                </div>
              </div>
              <fieldset className="user-profile-status">
                <legend>Estado</legend>
                {STATUS_OPTIONS.map((option) => (
                  <label className="user-profile-status-option" key={option.value}>
                    <input
                      checked={choice === option.value}
                      name="presence-choice"
                      onChange={() => setChoice(option.value)}
                      type="radio"
                      value={option.value}
                    />
                    <span aria-hidden="true" className="presence-dot" data-status={option.dot} />
                    {option.label}
                  </label>
                ))}
              </fieldset>
              <button className="user-profile-edit-button" onClick={startEditing} type="button">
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

              <label htmlFor="menu-custom-status">Estado personalizado</label>
              <input
                id="menu-custom-status"
                maxLength={64}
                onChange={(e) => setCustomStatus(e.target.value)}
                placeholder="¿Qué estás haciendo?"
                type="text"
                value={customStatus}
              />
              <span className="user-profile-edit-hint">
                Hasta 64 caracteres. Dejalo vacío para quitarlo.
              </span>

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
