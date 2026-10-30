import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import {
  MEDIA_IMAGE_RULES,
  SERVER_NAME_MAX_LENGTH,
  mediaApi,
  mediaUploadProblem,
  serversApi,
} from '@discordia/core';
import type { Server, ServerSummary, UpdateServerInput } from '@discordia/core';
import { cropImage } from './cropImage';
import type { CropArea, CropOutput } from './cropImage';
import { ImageCropDialog } from './ImageCropDialog';
import { SERVER_IMAGE_RULE_MESSAGES, describeServerSettingsError } from './serverSettingsErrors';
import type { ServerImageField as ImageField, ServerSettingsError } from './serverSettingsErrors';

type ImagePurpose = 'server_icon' | 'server_banner';

/** keep: lo guardado; remove: quitarla (null); file: una nueva (uploadedUrl tras subirla). */
type ImageDraft =
  | { kind: 'keep' }
  | { kind: 'remove' }
  | { kind: 'file'; file: File; preview: string | null; uploadedUrl?: string };

const KEEP: ImageDraft = { kind: 'keep' };

const ACCEPT = MEDIA_IMAGE_RULES.server_icon.types.join(',');

const PURPOSE: Record<ImageField, ImagePurpose> = {
  iconUrl: 'server_icon',
  bannerUrl: 'server_banner',
};

/** Recortador por imagen: el ícono como en el rail (1:1, redondo); el banner 16:9. */
const CROP: Record<
  ImageField,
  { aspect: number; shape: 'round' | 'rect'; title: string; output: CropOutput }
> = {
  iconUrl: {
    aspect: 1,
    shape: 'round',
    title: 'Recortar ícono',
    output: { maxWidth: 512, maxHeight: 512, name: 'server-icon' },
  },
  bannerUrl: {
    aspect: 16 / 9,
    shape: 'rect',
    title: 'Recortar banner',
    output: { maxWidth: 1600, maxHeight: 900, name: 'server-banner' },
  },
};

const CROP_FAILED_MESSAGE = 'No pudimos procesar la imagen. Probá con otra.';

function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'El nombre no puede estar vacío.';
  if (trimmed.length > SERVER_NAME_MAX_LENGTH) {
    return `El nombre puede tener hasta ${SERVER_NAME_MAX_LENGTH} caracteres.`;
  }
  return null;
}

const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

const createPreview = (file: File): string | null =>
  typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;

const revokePreview = (draft: ImageDraft) => {
  if (draft.kind === 'file' && draft.preview && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(draft.preview);
  }
};

interface ServerProfileSettingsProps {
  server: ServerSummary;
  /** Respuesta del PATCH: el estado vigente para la lista de servidores. */
  onSaved: (server: Server) => void;
  onSavingChange?: (saving: boolean) => void;
}

/**
 * Nombre, ícono y banner del servidor (SCRUM-53). Solo se monta con canManage (owner
 * o ADMINISTRATOR); discordia-servers lo vuelve a validar. Guardar sube las imágenes
 * nuevas a media y manda en el PATCH solo lo que cambió. Si algo falla, el borrador
 * queda como estaba (y una imagen ya subida no se vuelve a subir al reintentar).
 */
export function ServerProfileSettings({
  server,
  onSaved,
  onSavingChange,
}: ServerProfileSettingsProps) {
  const ids = useId();
  // null = sin tocar: muestra el nombre vigente, aunque cambie en vivo.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [images, setImages] = useState<Record<ImageField, ImageDraft>>({
    iconUrl: KEEP,
    bannerUrl: KEEP,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ServerSettingsError | null>(null);
  const [saved, setSaved] = useState(false);
  // Imagen elegida que todavía se está recortando (object URL del original).
  const [cropping, setCropping] = useState<{ field: ImageField; src: string } | null>(null);
  const iconInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const imagesRef = useRef(images);
  imagesRef.current = images;

  const croppingRef = useRef(cropping);
  croppingRef.current = cropping;

  useEffect(
    () => () => {
      Object.values(imagesRef.current).forEach(revokePreview);
      if (croppingRef.current) URL.revokeObjectURL(croppingRef.current.src);
    },
    [],
  );

  const name = nameDraft ?? server.name;
  const nameError = nameDraft === null ? null : nameProblem(nameDraft);
  const nameChanged = nameDraft !== null && nameDraft.trim() !== server.name;
  const imageChanged = (field: ImageField) => {
    const draft = images[field];
    if (draft.kind === 'file') return true;
    return draft.kind === 'remove' && Boolean(server[field]);
  };
  const isDirty = nameChanged || imageChanged('iconUrl') || imageChanged('bannerUrl');

  const setImage = (field: ImageField, draft: ImageDraft) => {
    setImages((current) => {
      if (current[field] !== draft) revokePreview(current[field]);
      return { ...current, [field]: draft };
    });
    setSaved(false);
  };

  const pickImage = (field: ImageField) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // El formato se valida antes de recortar; el tamaño, sobre la imagen ya recortada
    // (así una foto grande del celular pasa después de achicarla).
    if (!MEDIA_IMAGE_RULES[PURPOSE[field]].types.includes(file.type)) {
      setError({ message: SERVER_IMAGE_RULE_MESSAGES[field], retryable: false });
      return;
    }
    setError(null);
    setCropping({ field, src: URL.createObjectURL(file) });
  };

  const closeCropper = () => {
    if (cropping) URL.revokeObjectURL(cropping.src);
    setCropping(null);
  };

  const applyCrop = async (area: CropArea) => {
    if (!cropping) return;
    const { field, src } = cropping;
    try {
      const file = await cropImage(src, area, CROP[field].output);
      const tooBig = mediaUploadProblem(PURPOSE[field], {
        contentType: file.type,
        sizeBytes: file.size,
      });
      if (tooBig) {
        setError({ message: SERVER_IMAGE_RULE_MESSAGES[field], retryable: false });
      } else {
        setError(null);
        setImage(field, { kind: 'file', file, preview: createPreview(file) });
      }
    } catch {
      setError({ message: CROP_FAILED_MESSAGE, retryable: false });
    }
    closeCropper();
  };

  const discard = () => {
    Object.values(images).forEach(revokePreview);
    setImages({ iconUrl: KEEP, bannerUrl: KEEP });
    setNameDraft(null);
    setError(null);
    setSaved(false);
  };

  /** Sube la imagen nueva si hace falta y devuelve el valor para el PATCH. */
  const resolveImage = async (field: ImageField): Promise<string | null | undefined> => {
    const draft = imagesRef.current[field];
    if (draft.kind === 'keep') return undefined;
    if (draft.kind === 'remove') return server[field] ? null : undefined;
    if (draft.uploadedUrl) return draft.uploadedUrl;
    const uploadedUrl = await mediaApi.uploadImage(
      PURPOSE[field],
      { contentType: draft.file.type, sizeBytes: draft.file.size },
      draft.file,
    );
    setImages((current) =>
      current[field] === draft ? { ...current, [field]: { ...draft, uploadedUrl } } : current,
    );
    return uploadedUrl;
  };

  const save = async () => {
    if (isSaving || !isDirty || nameError) return;
    setIsSaving(true);
    onSavingChange?.(true);
    setError(null);
    setSaved(false);
    let uploading: ImageField | null = null;
    try {
      const input: UpdateServerInput = {};
      if (nameChanged && nameDraft !== null) input.name = nameDraft.trim();
      for (const field of ['iconUrl', 'bannerUrl'] as const) {
        uploading = field;
        const value = await resolveImage(field);
        if (value !== undefined) input[field] = value;
      }
      uploading = null;
      const updated = await serversApi.update(server.id, input);
      onSaved(updated);
      Object.values(imagesRef.current).forEach(revokePreview);
      setImages({ iconUrl: KEEP, bannerUrl: KEEP });
      setNameDraft(null);
      setSaved(true);
    } catch (caught) {
      setError(describeServerSettingsError(caught, uploading));
    } finally {
      setIsSaving(false);
      onSavingChange?.(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save();
  };

  const shownImage = (field: ImageField): string | null => {
    const draft = images[field];
    if (draft.kind === 'remove') return null;
    if (draft.kind === 'file') return draft.preview ?? draft.uploadedUrl ?? null;
    return server[field] ?? null;
  };
  const icon = shownImage('iconUrl');
  const banner = shownImage('bannerUrl');
  // Para los alt y las iniciales: el borrador si sirve, si no el nombre guardado.
  const displayName = name.trim() || server.name;
  const nameId = `${ids}-name`;
  const nameHintId = `${ids}-name-hint`;

  return (
    <section
      className="ownership-settings-zone server-profile-settings"
      aria-labelledby={`${ids}-title`}
    >
      <h3 id={`${ids}-title`}>Información del servidor</h3>
      <p>El nombre, el ícono y el banner los ven todos los miembros.</p>
      <form className="server-profile-form" noValidate onSubmit={onSubmit}>
        <label htmlFor={nameId}>Nombre del servidor</label>
        <input
          aria-describedby={nameHintId}
          aria-invalid={nameError ? true : undefined}
          disabled={isSaving}
          id={nameId}
          onChange={(event) => {
            setNameDraft(event.target.value);
            setSaved(false);
          }}
          type="text"
          value={name}
        />
        <p
          className={
            nameError
              ? 'message-error server-profile-counter'
              : 'settings-hint server-profile-counter'
          }
          id={nameHintId}
          role={nameError ? 'alert' : undefined}
        >
          {nameError ?? `${name.trim().length}/${SERVER_NAME_MAX_LENGTH} caracteres`}
        </p>

        <div className="server-profile-image">
          <span className="server-profile-label" id={`${ids}-icon`}>
            Ícono
          </span>
          <div className="server-profile-image-row">
            {icon ? (
              <img alt={`Ícono de ${displayName}`} className="server-profile-icon" src={icon} />
            ) : (
              <span aria-hidden="true" className="server-profile-icon server-profile-icon-empty">
                {getInitials(displayName)}
              </span>
            )}
            <div className="server-profile-image-actions">
              <button
                className="secondary-button"
                disabled={isSaving}
                onClick={() => iconInput.current?.click()}
                type="button"
              >
                Cambiar ícono
              </button>
              {icon && (
                <button
                  className="secondary-button"
                  disabled={isSaving}
                  onClick={() => setImage('iconUrl', server.iconUrl ? { kind: 'remove' } : KEEP)}
                  type="button"
                >
                  Quitar ícono
                </button>
              )}
            </div>
          </div>
          <input
            accept={ACCEPT}
            aria-labelledby={`${ids}-icon`}
            data-testid="server-icon-input"
            hidden
            onChange={pickImage('iconUrl')}
            ref={iconInput}
            type="file"
          />
        </div>

        <div className="server-profile-image">
          <span className="server-profile-label" id={`${ids}-banner`}>
            Banner
          </span>
          {banner ? (
            <img alt={`Banner de ${displayName}`} className="server-profile-banner" src={banner} />
          ) : (
            <div className="server-profile-banner server-profile-banner-empty">Sin banner</div>
          )}
          <div className="server-profile-image-actions">
            <button
              className="secondary-button"
              disabled={isSaving}
              onClick={() => bannerInput.current?.click()}
              type="button"
            >
              Cambiar banner
            </button>
            {banner && (
              <button
                className="secondary-button"
                disabled={isSaving}
                onClick={() => setImage('bannerUrl', server.bannerUrl ? { kind: 'remove' } : KEEP)}
                type="button"
              >
                Quitar banner
              </button>
            )}
          </div>
          <input
            accept={ACCEPT}
            aria-labelledby={`${ids}-banner`}
            data-testid="server-banner-input"
            hidden
            onChange={pickImage('bannerUrl')}
            ref={bannerInput}
            type="file"
          />
        </div>
        <p className="settings-hint">JPEG, PNG o WebP, hasta 5 MB.</p>

        {error && (
          <div className="message-error server-profile-error" role="alert">
            <span>{error.message}</span>
            {error.retryable && (
              <button
                className="secondary-button"
                disabled={isSaving}
                onClick={() => void save()}
                type="button"
              >
                Reintentar
              </button>
            )}
          </div>
        )}
        {isSaving && <p role="status">Guardando…</p>}
        {saved && !isDirty && <p role="status">Cambios guardados.</p>}

        <div className="server-profile-actions">
          <button
            className="secondary-button"
            disabled={isSaving || (!isDirty && !error)}
            onClick={discard}
            type="button"
          >
            Descartar cambios
          </button>
          <button
            className="primary-button"
            disabled={isSaving || !isDirty || Boolean(nameError)}
            type="submit"
          >
            {isSaving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
      {cropping && (
        <ImageCropDialog
          aspect={CROP[cropping.field].aspect}
          description="Arrastrá la imagen para encuadrarla y usá el zoom para acercarla."
          imageSrc={cropping.src}
          onApply={applyCrop}
          onCancel={closeCropper}
          shape={CROP[cropping.field].shape}
          title={CROP[cropping.field].title}
        />
      )}
    </section>
  );
}
