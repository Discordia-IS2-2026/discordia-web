import { useMemo, useRef, useState } from 'react';

import {
  canShowForwardSource,
  filterForwardTargets,
  forwardErrorMessage,
  forwardMessage,
  forwardTargetKey,
  useForwardTargets,
} from '@discordia/core';
import type { ForwardOrigin, ForwardTarget, Message } from '@discordia/core';

import { useToast } from '../../state/ToastContext';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { TextField } from '../../ui/TextField';

/** Lo que hace falta del mensaje: sirve para canales y chats privados. */
type ForwardableMessage = Pick<Message, 'messageId' | 'content' | 'attachments'>;

interface ForwardMessageModalProps {
  message: ForwardableMessage;
  /** Dónde está el mensaje: decide si se ofrece mostrar de qué servidor viene. */
  origin: ForwardOrigin;
  onClose: () => void;
}

const attachmentsLabel = (count: number, isGif: boolean): string =>
  isGif ? 'GIF' : count === 1 ? '1 archivo adjunto' : `${count} archivos adjuntos`;

/**
 * Reenviar un mensaje (como en Discord): se elige un destino (un chat privado o un
 * canal donde se puede escribir) y, si el original es de un canal, si se muestra
 * de qué servidor viene. El origen de un chat privado nunca se muestra.
 */
export function ForwardMessageModal({ message, origin, onClose }: ForwardMessageModalProps) {
  const toast = useToast();
  const { targets, loading, error: loadError } = useForwardTargets(true);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ForwardTarget | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const visible = useMemo(() => filterForwardTargets(targets, query), [targets, query]);
  const offerSource = canShowForwardSource(origin);
  const attachments = message.attachments ?? [];
  const isGif = attachments.some((item) => item.kind === 'gif');

  const send = async () => {
    if (!selected || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      await forwardMessage({ messageId: message.messageId, origin, target: selected, showSource });
      toast.show(
        selected.kind === 'channel'
          ? `Mensaje reenviado a #${selected.channelName}.`
          : `Mensaje reenviado a ${selected.name}.`,
        { tone: 'success' },
      );
      onClose();
    } catch (caught) {
      setError(forwardErrorMessage(caught));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <Modal busy={sending} labelledBy="forward-message-title" onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold" id="forward-message-title">
            Reenviar mensaje
          </h2>
          <p className="mt-1 text-sm text-fg-subtle">Elegí a dónde mandarlo.</p>
        </div>
        <Icon className="text-fg-subtle" name="forward" size={24} />
      </div>

      <blockquote
        className="mt-3 rounded-xl border-l-2 border-white/15 bg-white/[0.02] px-3 py-2 text-sm text-fg-secondary"
        data-testid="forward-preview"
      >
        {message.content.length > 0 && (
          <p className="line-clamp-3 break-words">{message.content}</p>
        )}
        {attachments.length > 0 && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-subtle">
            <Icon name="file" size={12} />
            {attachmentsLabel(attachments.length, isGif)}
          </p>
        )}
      </blockquote>

      <TextField
        className="mt-3"
        compact
        data-autofocus
        hideLabel
        icon="search"
        label="Buscar destino"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar canales o personas"
        value={query}
      />

      <div
        className="mt-2 max-h-[40vh] min-h-24 overflow-y-auto"
        role="radiogroup"
        aria-label="Destino"
      >
        {loading && targets.length === 0 ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-fg-subtle">
            <Spinner /> Cargando destinos…
          </p>
        ) : loadError ? (
          <p className="py-6 text-center text-sm text-danger-300" role="alert">
            {loadError}
          </p>
        ) : visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-fg-subtle">
            {query.trim() ? 'No hay destinos con ese nombre.' : 'No hay a dónde reenviarlo.'}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {visible.map((target) => {
              const key = forwardTargetKey(target);
              const checked = selected !== null && forwardTargetKey(selected) === key;
              return (
                <li key={key}>
                  <button
                    aria-checked={checked}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none',
                      checked && 'bg-primary-500/15 hover:bg-primary-500/20',
                    )}
                    disabled={sending}
                    onClick={() => setSelected(target)}
                    role="radio"
                    type="button"
                  >
                    {target.kind === 'dm' ? (
                      <Avatar
                        id={target.recipientId}
                        name={target.name}
                        size="sm"
                        src={target.avatarUrl}
                      />
                    ) : (
                      <Avatar
                        id={target.serverId}
                        name={target.serverName}
                        size="sm"
                        src={target.serverIconUrl}
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {target.kind === 'dm' ? (
                          target.name
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-fg-faint">
                              {target.isThread ? '↳ ' : '# '}
                            </span>
                            {target.channelName}
                          </>
                        )}
                      </span>
                      <span className="block truncate text-xs text-fg-subtle">
                        {target.kind === 'dm' ? 'Mensaje directo' : target.serverName}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cx(
                        'grid h-4 w-4 place-items-center rounded-full border',
                        checked ? 'border-primary-400 bg-primary-500' : 'border-white/30',
                      )}
                    >
                      {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {offerSource && (
        <label className="mt-3 flex items-start gap-2 text-sm text-fg-secondary">
          <input
            checked={showSource}
            className="mt-0.5 h-4 w-4 accent-[var(--color-primary-500)]"
            disabled={sending}
            onChange={(event) => setShowSource(event.target.checked)}
            type="checkbox"
          />
          <span>
            Mostrar de qué servidor viene
            <span className="block text-xs text-fg-subtle">
              Quien lo reciba va a ver el canal y el servidor del mensaje original.
            </span>
          </span>
        </label>
      )}

      {error && (
        <p
          className="mt-3 rounded-xl bg-danger-500/10 px-3 py-2 text-sm text-danger-300"
          role="alert"
        >
          {error}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <Button disabled={sending} onClick={onClose} size="sm" variant="secondary">
          Cancelar
        </Button>
        <Button
          disabled={!selected}
          icon={<Icon name="forward" size={16} />}
          loading={sending}
          onClick={() => void send()}
          size="sm"
        >
          Reenviar
        </Button>
      </div>
    </Modal>
  );
}
