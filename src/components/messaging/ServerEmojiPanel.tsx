import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import {
  EMOJI_RULES,
  emojiCapacityProblem,
  emojiErrorMessage,
  emojiFileProblem,
  emojiNameProblem,
  forgetDeletedEmoji,
  formatCustomEmojiToken,
  rememberCreatedEmoji,
  serversApi,
  suggestEmojiName,
  uploadServerEmoji,
} from '@discordia/core';

import { isCustomEmojiLocked } from '../../features/premium/customEmojis';
import type { CustomEmoji, CustomEmojiPickerOptions } from '../../features/premium/customEmojis';
import { Icon } from '../../ui/Icon';
import { cx } from '../../ui/cx';

interface ServerEmojiPanelProps {
  /** Emojis de los servidores del usuario y el servidor actual (`useCustomEmojiPicker`). */
  custom: CustomEmojiPickerOptions;
  /** Inserta el token `<:nombre:id>` en el composer. */
  onSelect: (token: string) => void;
  onClose: () => void;
  /** Pestaña "Personalizados" del popup del composer: sin borde ni rol de diálogo. */
  embedded?: boolean;
}

const ACCEPT = EMOJI_RULES.types.join(',');

/**
 * Mini menú del botón de emojis del servidor, al lado del de GIF.
 *
 * - Todos: los emojis del servidor actual para insertarlos en el mensaje.
 * - Con `canManage` (owner, MANAGE_EMOJIS o ADMINISTRATOR): cargar uno nuevo y
 *   eliminar (CA1–CA3). Sin permiso no aparecen esas opciones (CA4); servers lo
 *   valida igual.
 * - Los de otros servidores (y los animados) se ven con candado sin Premium:
 *   tocarlos abre el modal de Premium.
 */
export function ServerEmojiPanel({
  custom,
  onSelect,
  onClose,
  embedded = false,
}: ServerEmojiPanelProps) {
  const ids = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'use' | 'upload' | 'manage'>('use');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [removing, setRemoving] = useState<CustomEmoji | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const list = custom.currentList;
  const canManage = list?.canManage === true;
  const own = custom.emojis.filter((emoji) => emoji.serverId === custom.currentServerId);
  const others = custom.emojis.filter((emoji) => emoji.serverId !== custom.currentServerId);
  const full = list ? own.length >= list.capacity : false;

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const resetUpload = () => {
    setFile(null);
    setPreview(null);
    setName('');
    setError(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const pick = (emoji: CustomEmoji) => {
    if (isCustomEmojiLocked(emoji, custom.currentServerId, custom.isPremium)) {
      onClose();
      custom.onLocked();
      return;
    }
    onSelect(formatCustomEmojiToken(emoji));
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    // CA2: formato o tamaño inválidos se avisan antes de subir nada.
    const problem = emojiFileProblem({ contentType: picked.type, sizeBytes: picked.size });
    if (problem) {
      resetUpload();
      setError(problem);
      return;
    }
    setFile(picked);
    setName(suggestEmojiName(picked.name));
    setError(null);
  };

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !list || !custom.currentServerId) return;
    const problem = emojiNameProblem(name, own) ?? emojiCapacityProblem(own.length, list.capacity);
    if (problem) {
      setError(problem);
      return;
    }
    setIsUploading(true);
    setError(null);
    try {
      const emoji = await uploadServerEmoji(
        custom.currentServerId,
        name,
        { contentType: file.type, sizeBytes: file.size },
        file,
        { emojis: list.emojis, capacity: list.capacity },
      );
      rememberCreatedEmoji(emoji);
      resetUpload();
      setMode('use');
      setNotice(`:${emoji.name}: ya está disponible para los miembros.`);
    } catch (caught) {
      setError(emojiErrorMessage(caught));
    } finally {
      setIsUploading(false);
    }
  };

  const remove = async () => {
    if (!removing || !custom.currentServerId) return;
    setIsRemoving(true);
    setError(null);
    try {
      await serversApi.deleteEmoji(custom.currentServerId, removing.id);
      forgetDeletedEmoji(custom.currentServerId, removing.id);
      setNotice(`:${removing.name}: eliminado. Los mensajes viejos lo siguen mostrando.`);
      setRemoving(null);
    } catch (caught) {
      setError(emojiErrorMessage(caught));
    } finally {
      setIsRemoving(false);
    }
  };

  const tile = (emoji: CustomEmoji, managing = false) => {
    const locked =
      !managing && isCustomEmojiLocked(emoji, custom.currentServerId, custom.isPremium);
    const label = managing
      ? `Eliminar :${emoji.name}:`
      : `:${emoji.name}:${emoji.animated ? ' (animado)' : ''}${locked ? ', requiere Premium' : ''}`;
    return (
      <button
        aria-label={label}
        className={cx(
          'emoji-option emoji-custom',
          locked && 'is-locked',
          managing && 'is-managing',
        )}
        data-locked={locked || undefined}
        key={emoji.id}
        onClick={() => (managing ? setRemoving(emoji) : pick(emoji))}
        role="option"
        title={label}
        type="button"
      >
        <img alt="" className="emoji-custom-image" src={emoji.url} />
        <span aria-hidden="true" className="server-emoji-name">
          {emoji.name}
        </span>
        {locked && (
          <span aria-hidden="true" className="emoji-lock">
            <Icon name="lock" size={12} />
          </span>
        )}
        {managing && (
          <span aria-hidden="true" className="emoji-lock bg-danger-500/80">
            <Icon name="x" size={12} />
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      aria-label={embedded ? undefined : 'Emojis del servidor'}
      className={cx('emoji-picker server-emoji-panel', embedded && 'is-embedded')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      role={embedded ? undefined : 'dialog'}
    >
      <div className="flex items-center gap-2 px-3 pt-3">
        <p className="mr-auto text-base font-semibold">
          {embedded ? 'Emojis personalizados' : 'Emojis del servidor'}
        </p>
        {list && (
          <span className="text-xs text-fg-subtle" role="status">
            {own.length} de {list.capacity}
          </span>
        )}
        {canManage && (
          <>
            <button
              aria-pressed={mode === 'upload'}
              className={cx(
                'rounded-md px-2 py-1 text-xs font-semibold transition-colors hover:bg-white/10 disabled:opacity-50',
                mode === 'upload' && 'bg-primary-500/20 text-primary-200',
              )}
              disabled={full && mode !== 'upload'}
              onClick={() => {
                setMode(mode === 'upload' ? 'use' : 'upload');
                setRemoving(null);
                setNotice(null);
                setError(null);
              }}
              title={full ? 'No quedan lugares disponibles' : undefined}
              type="button"
            >
              Cargar
            </button>
            <button
              aria-pressed={mode === 'manage'}
              className={cx(
                'rounded-md px-2 py-1 text-xs font-semibold transition-colors hover:bg-white/10 disabled:opacity-50',
                mode === 'manage' && 'bg-danger-500/20 text-danger-300',
              )}
              disabled={own.length === 0}
              onClick={() => {
                setMode(mode === 'manage' ? 'use' : 'manage');
                resetUpload();
                setRemoving(null);
                setNotice(null);
              }}
              type="button"
            >
              Eliminar
            </button>
          </>
        )}
      </div>

      <div className="emoji-picker-body">
        {notice && (
          <p className="mb-2 rounded-md bg-white/5 px-2 py-1.5 text-xs" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="mb-2 text-xs text-danger-300" role="alert">
            {error}
          </p>
        )}

        {mode === 'upload' && (
          <form
            aria-label="Cargar emoji"
            className="mb-3 flex flex-col gap-2"
            noValidate
            onSubmit={upload}
          >
            <div className="flex items-center gap-2">
              <button
                aria-labelledby={`${ids}-file`}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-dashed border-white/20 text-fg-subtle hover:border-primary-300 hover:text-primary-200"
                disabled={isUploading}
                onClick={() => fileInput.current?.click()}
                type="button"
              >
                {preview ? (
                  <img alt="" className="h-9 w-9 object-contain" src={preview} />
                ) : (
                  <Icon name="plus" size={18} />
                )}
              </button>
              <span className="sr-only" id={`${ids}-file`}>
                Elegir imagen del emoji
              </span>
              <input
                aria-label="Nombre del emoji"
                className="min-w-0 flex-1 rounded-md bg-field px-2 py-1.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50"
                disabled={isUploading || !file}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
                placeholder={file ? 'nombre_del_emoji' : 'Elegí una imagen'}
                value={name}
              />
            </div>
            <p className="text-[11px] text-fg-subtle">
              PNG, WebP o GIF de hasta 5 MB. Nombre de 2 a 32 letras, números o _.
            </p>
            <input
              accept={ACCEPT}
              data-testid="emoji-file-input"
              hidden
              onChange={choose}
              ref={fileInput}
              type="file"
            />
            <div className="flex justify-end gap-2">
              <button
                className="rounded-md px-3 py-1 text-xs hover:bg-white/10"
                disabled={isUploading}
                onClick={() => {
                  resetUpload();
                  setMode('use');
                }}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="rounded-md bg-primary-500 px-3 py-1 text-xs font-semibold text-fg disabled:opacity-50"
                disabled={!file || isUploading}
                type="submit"
              >
                {isUploading ? 'Cargando...' : 'Cargar emoji'}
              </button>
            </div>
          </form>
        )}

        {removing && (
          <div
            className="mb-3 rounded-md border border-danger-500/30 bg-danger-500/10 p-2 text-xs"
            role="alertdialog"
            aria-label="Eliminar emoji"
          >
            <p>
              ¿Eliminar <strong>:{removing.name}:</strong>? No se va a poder usar en mensajes ni
              reacciones nuevos; los que ya lo tienen lo siguen mostrando.
            </p>
            <div className="mt-2 flex justify-end gap-2">
              <button
                className="rounded-md px-2 py-1 hover:bg-white/10"
                disabled={isRemoving}
                onClick={() => setRemoving(null)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="rounded-md bg-danger-500 px-2 py-1 font-semibold text-fg disabled:opacity-50"
                disabled={isRemoving}
                onClick={() => void remove()}
                type="button"
              >
                {isRemoving ? 'Eliminando...' : 'Eliminar emoji'}
              </button>
            </div>
          </div>
        )}

        {/* En un mensaje directo no hay "este servidor": solo los de tus servidores. */}
        {custom.currentServerId && (
          <p className="emoji-picker-heading">
            {mode === 'manage' ? 'Elegí el emoji a eliminar' : 'Este servidor'}
          </p>
        )}
        {!custom.currentServerId ? null : own.length === 0 ? (
          <p className="emoji-picker-empty">
            {canManage
              ? 'Todavía no hay emojis. Tocá "Cargar" para crear el primero.'
              : 'Este servidor todavía no tiene emojis.'}
          </p>
        ) : (
          <div aria-label="Emojis de este servidor" className="emoji-grid" role="listbox">
            {own.map((emoji) => tile(emoji, mode === 'manage'))}
          </div>
        )}

        {!custom.currentServerId && others.length === 0 && (
          <p className="emoji-picker-empty">
            Tus servidores todavía no tienen emojis personalizados.
          </p>
        )}

        {mode !== 'manage' && others.length > 0 && (
          <>
            <p
              className={cx(
                'emoji-picker-heading flex items-center gap-1',
                custom.currentServerId && 'mt-3',
              )}
            >
              {custom.currentServerId ? 'Otros servidores' : 'Tus servidores'}
              {!custom.isPremium && (
                <span className="inline-flex items-center gap-1 text-[10px] text-warning-300">
                  <Icon name="diamond" size={10} /> Premium
                </span>
              )}
            </p>
            <div aria-label="Emojis de otros servidores" className="emoji-grid" role="listbox">
              {others.map((emoji) => tile(emoji))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
