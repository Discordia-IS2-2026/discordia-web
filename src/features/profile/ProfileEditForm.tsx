import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import type { RegisteredUser, UserProfile } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { StatusEmojiPicker } from './StatusEmojiPicker';
import { profileSaveErrorMessage } from './useMyProfile';
import type { ProfileDraft } from './useMyProfile';

const input =
  'field-compact w-full rounded-xl bg-field px-3 py-2.5 text-sm text-fg outline-none placeholder:text-fg-faint';
const label = 'text-xs font-bold tracking-wider text-fg-subtle uppercase';

interface ProfileEditFormProps {
  user: RegisteredUser;
  profile: UserProfile | null;
  titleId: string;
  onSave: (draft: ProfileDraft) => Promise<unknown>;
  onDone: () => void;
}

/** Edición del perfil propio: avatar, nombre, descripción y estado personalizado. */
export function ProfileEditForm({ user, profile, titleId, onSave, onDone }: ProfileEditFormProps) {
  const [name, setName] = useState(profile?.name ?? user.name);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [customStatus, setCustomStatus] = useState(profile?.custom_status ?? '');
  const [emoji, setEmoji] = useState<string | null>(profile?.custom_status_emoji ?? null);
  const [avatar, setAvatar] = useState<File | null | undefined>(undefined);
  const [preview, setPreview] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL?.(preview)), [preview]);

  const currentAvatar = avatar === null ? null : (preview ?? profile?.avatar_url ?? null);

  const pickAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setAvatar(file ?? undefined);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await onSave({ name, bio, customStatus, customStatusEmoji: emoji, avatar });
      onDone();
    } catch (caught) {
      setError(profileSaveErrorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="grid gap-4 p-6" onSubmit={submit}>
      <h2 className="text-lg font-extrabold" id={titleId}>
        Editar perfil
      </h2>
      <div className="flex items-center gap-4">
        <button
          aria-label="Cambiar avatar"
          className="group relative rounded-avatar-2xl focus-visible:outline-2 focus-visible:outline-primary-300"
          onClick={() => fileRef.current?.click()}
          type="button"
        >
          {currentAvatar ? (
            <img
              alt={`Avatar de ${name || user.name}`}
              className="h-20 w-20 rounded-avatar-2xl object-cover"
              src={currentAvatar}
            />
          ) : (
            <Avatar
              className="h-20 w-20"
              id={user.id}
              name={name || user.name}
              size="xl"
              tone="tone-self"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 grid place-items-center rounded-avatar-2xl bg-black/50 text-xs font-bold opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            Cambiar
          </span>
        </button>
        {currentAvatar && (
          <Button
            aria-label="Quitar avatar"
            onClick={() => {
              setAvatar(null);
              setPreview(null);
              if (fileRef.current) fileRef.current.value = '';
            }}
            size="sm"
            variant="danger-soft"
          >
            Quitar
          </Button>
        )}
        <input
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={pickAvatar}
          ref={fileRef}
          type="file"
        />
      </div>

      <div className="grid gap-1.5">
        <label className={label} htmlFor="menu-name">
          Nombre
        </label>
        <input
          className={input}
          id="menu-name"
          onChange={(event) => setName(event.target.value)}
          required
          type="text"
          value={name}
        />
      </div>
      <div className="grid gap-1.5">
        <label className={label} htmlFor="menu-bio">
          Descripción
        </label>
        <textarea
          className={`${input} resize-none`}
          id="menu-bio"
          maxLength={190}
          onChange={(event) => setBio(event.target.value)}
          rows={2}
          value={bio}
        />
      </div>
      <div className="grid gap-1.5">
        <label className={label} htmlFor="menu-custom-status">
          Estado personalizado
        </label>
        <div className="flex items-center gap-2">
          <button
            aria-expanded={isPickerOpen}
            aria-haspopup="dialog"
            aria-label={emoji ? 'Cambiar emoji del estado' : 'Elegir emoji para el estado'}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5 text-lg transition-colors hover:bg-white/10"
            onClick={() => setIsPickerOpen(true)}
            type="button"
          >
            <span aria-hidden="true">{emoji ?? '😀'}</span>
          </button>
          <input
            className={input}
            id="menu-custom-status"
            maxLength={64}
            onChange={(event) => setCustomStatus(event.target.value)}
            placeholder="¿Qué estás haciendo?"
            type="text"
            value={customStatus}
          />
          {emoji && (
            <IconButton
              icon="x"
              label="Quitar emoji del estado"
              onClick={() => setEmoji(null)}
              variant="soft"
            />
          )}
        </div>
        <span className="text-xs text-fg-faint">
          Hasta 64 caracteres. Elegí un emoji y contá qué estás haciendo.
        </span>
      </div>

      {error && (
        <p
          className="animate-shake rounded-xl bg-danger-500/10 px-3 py-2 text-sm text-danger-300"
          role="alert"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button disabled={isSaving} onClick={onDone} variant="secondary">
          Cancelar
        </Button>
        <Button loading={isSaving} type="submit">
          {isSaving ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>

      {isPickerOpen && (
        <StatusEmojiPicker
          onClose={() => setIsPickerOpen(false)}
          onSelect={(selected) => {
            setEmoji(selected);
            setIsPickerOpen(false);
          }}
        />
      )}
    </form>
  );
}
