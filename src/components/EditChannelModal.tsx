import { useEffect, useRef, useState } from 'react';

import { getUserErrorMessage } from '@discordia/core';

import { useChannelPermissions } from '@discordia/core';
import type { Category, Channel, UpdateChannelInput } from '@discordia/core';
import type { MutableRefObject } from 'react';
import type { ChannelSettingsSection } from './ChannelContextMenu';
import { ChannelPermissionsEditor } from './ChannelPermissionsEditor';
import { useRoleSuccessToast } from '../hooks/useRoleSuccessToast';
import { useLightDismiss } from '../hooks/useLightDismiss';

interface EditChannelModalProps {
  channel: Channel;
  categories: Category[];
  onClose: () => void;
  onSave: (input: UpdateChannelInput) => Promise<Channel>;
  onSaved: (channel: Channel, keepOpen?: boolean) => void;
  onDelete: () => void;
  initialSection?: ChannelSettingsSection;
  canEditGeneral?: boolean;
  canEditPermissions?: boolean;
  leaveGuard?: MutableRefObject<() => boolean>;
}

export function EditChannelModal({
  channel,
  categories,
  onClose,
  onSave,
  onSaved,
  onDelete,
  initialSection = 'general',
  canEditGeneral = true,
  canEditPermissions = canEditGeneral,
  leaveGuard,
}: EditChannelModalProps) {
  const [section, setSection] = useState(initialSection);
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic ?? '');
  const [categoryId, setCategoryId] = useState(channel.categoryId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const savingRef = useRef(false);
  const previousFocusRef = useRef(document.activeElement);
  const mounted = useRef(true);
  const permissions = useChannelPermissions(
    channel.serverId,
    channel.id,
    channel.type,
    canEditPermissions,
  );
  const toast = useRoleSuccessToast(`${channel.serverId}:${channel.id}`);
  const hasChanges =
    name.trim() !== channel.name ||
    topic !== (channel.topic ?? '') ||
    categoryId !== (channel.categoryId ?? '');

  useEffect(() => {
    mounted.current = true;
    const dialog = dialogRef.current;
    const previousFocus = previousFocusRef.current;
    dialog?.showModal();
    closeRef.current?.focus();
    return () => {
      mounted.current = false;
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);
  const busy = isSaving || permissions.saving;
  const dirty = (canEditGeneral && hasChanges) || permissions.dirty;
  const canLeaveGeneral = () =>
    !savingRef.current &&
    !permissions.saving &&
    (!dirty || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'));
  useEffect(() => {
    if (!leaveGuard) return;
    leaveGuard.current = canLeaveGeneral;
    return () => {
      leaveGuard.current = () => true;
    };
  });
  useEffect(() => {
    if (!dirty && !busy) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const navigate = (event: MouseEvent) => {
      const link =
        event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (
        !link ||
        dialogRef.current?.contains(link) ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const url = new URL(link.href);
      // Full-page/external navigation is covered by beforeunload instead.
      if (
        url.origin !== window.location.origin ||
        url.pathname + url.search === window.location.pathname + window.location.search
      )
        return;
      if (!canLeaveGeneral()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', navigate, true);
    };
  });
  const refreshPermissions = permissions.refresh;
  useEffect(() => {
    const focus = () => {
      void refreshPermissions();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [refreshPermissions]);
  const requestClose = () => {
    if (canLeaveGeneral()) onClose();
  };
  const lightDismiss = useLightDismiss<HTMLDialogElement>(requestClose);

  return (
    <dialog
      {...lightDismiss}
      aria-labelledby="edit-channel-title"
      className="modal edit-channel-modal"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      ref={dialogRef}
    >
      <h2 id="edit-channel-title">Ajustes del canal</h2>
      <p className="channel-settings-summary">
        <strong>{channel.name}</strong> · Canal de {channel.type === 'TEXT' ? 'texto' : 'voz'}
      </p>
      <nav className="server-settings-tabs" aria-label="Configuración del canal">
        <button
          className="secondary-button"
          type="button"
          aria-pressed={section === 'general'}
          disabled={busy}
          onClick={() => setSection('general')}
        >
          General
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-pressed={section === 'permissions'}
          disabled={busy}
          onClick={() => {
            // The General form stays mounted, so its draft survives local navigation.
            setSection('permissions');
          }}
        >
          Permisos
        </button>
      </nav>
      <section hidden={section !== 'general'} aria-label="General del canal">
        {!canEditGeneral && (
          <p className="settings-hint">
            Modo lectura: solo el dueño puede modificar la configuración general del canal.
          </p>
        )}
        <p>Actualiza el nombre, el tema y la categoría del canal.</p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (savingRef.current || permissions.saving || !canEditGeneral || !hasChanges) return;
            const trimmedName = name.trim();
            if (!trimmedName || trimmedName.length > 100 || topic.length > 1024) {
              setError(
                'Escribe un nombre de 1 a 100 caracteres y un tema de como máximo 1024 caracteres.',
              );
              return;
            }
            const input: UpdateChannelInput = {};
            if (trimmedName !== channel.name) input.name = trimmedName;
            if (topic !== (channel.topic ?? '')) input.topic = topic || null;
            if (categoryId !== (channel.categoryId ?? '')) input.categoryId = categoryId || null;
            savingRef.current = true;
            setIsSaving(true);
            setError(null);
            try {
              const saved = await onSave(input);
              if (mounted.current) onSaved(saved, permissions.dirty);
            } catch (caughtError) {
              if (mounted.current)
                setError(getUserErrorMessage(caughtError, 'No se pudo actualizar el canal.'));
            } finally {
              savingRef.current = false;
              if (mounted.current) setIsSaving(false);
            }
          }}
        >
          <label htmlFor="edit-channel-name">Nombre del canal</label>
          <input
            autoComplete="off"
            disabled={busy || !canEditGeneral}
            id="edit-channel-name"
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
          <label htmlFor="edit-channel-topic">Tema del canal</label>
          <textarea
            aria-describedby="edit-channel-topic-hint"
            disabled={busy || !canEditGeneral}
            id="edit-channel-topic"
            maxLength={1024}
            onChange={(event) => setTopic(event.target.value)}
            rows={4}
            value={topic}
          />
          <p id="edit-channel-topic-hint">Déjalo vacío para quitar el tema. {topic.length}/1024</p>
          <label htmlFor="edit-channel-category">Categoría</label>
          <select
            id="edit-channel-category"
            disabled={busy || !canEditGeneral}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Sin categoría</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {canEditGeneral && (
            <div className="modal-actions">
              <button
                className="secondary-button"
                disabled={busy}
                onClick={requestClose}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="primary-button"
                disabled={busy || !name.trim() || !hasChanges}
                type="submit"
              >
                {isSaving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          )}
        </form>
        {canEditGeneral && (
          <div className="channel-danger-zone">
            <button
              className="danger-button"
              disabled={busy}
              onClick={() => {
                if (canLeaveGeneral()) onDelete();
              }}
              type="button"
            >
              Eliminar canal
            </button>
          </div>
        )}
      </section>
      <div hidden={section !== 'permissions'}>
        <ChannelPermissionsEditor
          editor={permissions}
          blocked={isSaving}
          onInteraction={toast.clear}
          onSaved={() => toast.show('Permisos del canal guardados')}
        />
      </div>
      <div
        className="role-order-toast-container"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {toast.notification && (
          <div key={toast.notification.id} className="mention-toast role-order-toast">
            {toast.notification.message}
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button
          ref={closeRef}
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={requestClose}
        >
          Cerrar
        </button>
      </div>
    </dialog>
  );
}
