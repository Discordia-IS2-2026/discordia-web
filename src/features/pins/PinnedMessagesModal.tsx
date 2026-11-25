import { useCallback, useEffect, useState } from 'react';

import { pinErrorMessage } from '@discordia/core';
import type { PinnedMessage, PublicUser } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { MessageContent } from '../chat/MessageContent';
import { formatTime } from '../chat/messageFormat';

interface PinnedMessagesModalProps {
  channelName?: string;
  /** Cómo se nombra el lugar en los textos: "este canal" o "este chat". */
  scopeLabel?: string;
  /** Fijados del canal; null mientras no se cargaron. */
  pins: PinnedMessage[] | null;
  loadPins: () => Promise<void>;
  /** Con PIN_MESSAGES (y sin aislamiento): cada fijado ofrece "Desfijar". */
  onUnpin?: (messageId: string) => Promise<void>;
  /** Ir al mensaje en el canal. */
  onJump?: (messageId: string) => void;
  currentUserId: string | null;
  profiles: Record<string, PublicUser>;
  roleNames: Record<string, string>;
  onClose: () => void;
}

const pinnedDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Mensajes fijados del canal, del más reciente al más viejo (como en Discord). */
export function PinnedMessagesModal({
  channelName,
  scopeLabel = 'este canal',
  pins,
  loadPins,
  onUnpin,
  onJump,
  currentUserId,
  profiles,
  roleNames,
  onClose,
}: PinnedMessagesModalProps) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [unpinning, setUnpinning] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      await loadPins();
    } catch (error) {
      setLoadError(pinErrorMessage(error, 'No se pudieron cargar los mensajes fijados.'));
    } finally {
      setIsLoading(false);
    }
  }, [loadPins]);

  // Siempre recarga al abrir: los eventos en vivo la mantienen al día mientras está abierta.
  useEffect(() => {
    void load();
  }, [load]);

  const unpin = async (messageId: string) => {
    if (!onUnpin) return;
    setUnpinning(messageId);
    setActionError(null);
    try {
      await onUnpin(messageId);
    } catch (error) {
      setActionError(pinErrorMessage(error, 'No se pudo desfijar el mensaje.'));
    } finally {
      setUnpinning(null);
    }
  };

  return (
    <Modal labelledBy="pinned-messages-title" onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold" id="pinned-messages-title">
            Mensajes fijados
          </h2>
          <p className="mt-1 text-sm text-fg-subtle">
            {channelName
              ? `Lo importante de #${channelName}, siempre a mano.`
              : 'Lo importante, siempre a mano.'}
          </p>
        </div>
        <Icon className="text-fg-subtle" name="pin" size={24} />
      </div>

      {actionError && (
        <p className="mt-3 text-xs text-danger-300" role="alert">
          {actionError}
        </p>
      )}

      <div className="mt-3 max-h-[60vh] min-h-24 overflow-y-auto">
        {pins === null && isLoading ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-fg-subtle">
            <Spinner /> Cargando mensajes fijados…
          </p>
        ) : loadError && pins === null ? (
          <div className="grid justify-items-center gap-2 py-6 text-center" role="alert">
            <p className="text-sm text-danger-300">{loadError}</p>
            <Button onClick={() => void load()} size="sm" variant="secondary">
              Reintentar
            </Button>
          </div>
        ) : !pins || pins.length === 0 ? (
          <EmptyState
            className="py-8"
            description={
              onUnpin
                ? 'Fijá un mensaje desde su menú para tenerlo siempre a mano.'
                : 'Cuando alguien fije un mensaje, va a aparecer acá.'
            }
            icon="pin"
            title={`${scopeLabel[0]!.toUpperCase()}${scopeLabel.slice(1)} no tiene mensajes fijados`}
          />
        ) : (
          <ul className="space-y-2">
            {pins.map(({ messageId, message, pinnedAt, pinnedBy }) => {
              const author = profiles[message.authorId];
              const authorName =
                message.authorId === currentUserId
                  ? 'Tú'
                  : (author?.name ?? message.authorId.slice(0, 8));
              const pinnerName =
                pinnedBy === currentUserId ? 'vos' : (profiles[pinnedBy]?.name ?? 'alguien');
              const attachments = message.attachments?.length ?? 0;
              const isGif = message.attachments?.some((item) => item.kind === 'gif') ?? false;
              return (
                <li
                  className="rounded-xl border border-white/5 bg-white/[0.02] p-3"
                  data-pinned-message-id={messageId}
                  key={messageId}
                >
                  <div className="flex items-start gap-3">
                    <Avatar
                      className="rounded-avatar-lg"
                      id={message.authorId}
                      name={author?.name ?? message.authorId}
                      size="sm"
                      src={author?.avatar_url}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-sm font-bold">{authorName}</span>
                        <span className="text-[11px] text-fg-faint">
                          {pinnedDate(message.createdAt)} {formatTime(message.createdAt)}
                        </span>
                      </div>
                      {message.poll ? (
                        <p className="mt-0.5 text-sm text-fg-secondary">
                          Encuesta: {message.poll.question}
                        </p>
                      ) : (
                        message.content.length > 0 && (
                          <MessageContent
                            authorId={message.authorId}
                            className="mt-0.5 line-clamp-6 text-sm text-fg-secondary"
                            content={message.content}
                            currentUserId={currentUserId}
                            mentionedRoles={message.mentionedRoles}
                            mentions={message.mentions}
                            mentionsEveryone={message.mentionsEveryone}
                            roleNames={roleNames}
                            users={profiles}
                          />
                        )
                      )}
                      {attachments > 0 && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-subtle">
                          <Icon name="file" size={12} />
                          {isGif
                            ? 'GIF'
                            : attachments === 1
                              ? '1 archivo adjunto'
                              : `${attachments} archivos adjuntos`}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-fg-faint">
                        Fijado por {pinnerName} el {pinnedDate(pinnedAt)}
                        {message.edited ? ' · editado' : ''}
                      </p>
                    </div>
                  </div>
                  {(onJump || onUnpin) && (
                    <div className="mt-2 flex justify-end gap-2">
                      {onJump && (
                        <Button
                          onClick={() => {
                            onJump(messageId);
                            onClose();
                          }}
                          size="sm"
                          variant="secondary"
                        >
                          Ir al mensaje
                        </Button>
                      )}
                      {onUnpin && (
                        <Button
                          disabled={unpinning !== null}
                          onClick={() => void unpin(messageId)}
                          size="sm"
                          variant="secondary"
                        >
                          {unpinning === messageId ? 'Desfijando…' : 'Desfijar'}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-4 flex justify-end">
        <Button onClick={onClose} size="sm" variant="secondary">
          Cerrar
        </Button>
      </div>
    </Modal>
  );
}
