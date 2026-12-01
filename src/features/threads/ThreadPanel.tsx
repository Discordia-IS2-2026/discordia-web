import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { getUserErrorMessage, serversApi, useAuth } from '@discordia/core';
import type { Channel, Message, ThreadChannel, UpdateThreadInput } from '@discordia/core';

import { ChannelView } from '../chat/ChannelView';
import type { ChannelSystemEvent } from '../chat/systemEvents';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';

interface ThreadPanelProps {
  serverId: string;
  serverName?: string;
  parentChannel: Channel;
  thread: ThreadChannel;
  onClose: () => void;
  onUpdated: (thread: ThreadChannel) => void;
  /** Mensaje del hilo al que hacer scroll al abrir (notificaciones, búsqueda). */
  initialMessageId?: string;
}

/**
 * Panel lateral de un hilo. Reutiliza ChannelView: los mensajes del hilo viven
 * en messaging bajo el UUID del hilo, igual que cualquier otro canal.
 */
export function ThreadPanel({
  serverId,
  serverName,
  parentChannel,
  thread,
  onClose,
  onUpdated,
  initialMessageId,
}: ThreadPanelProps) {
  const { user } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Igual que el backend: renombrar y archivar es solo de quien inició el hilo
  // (ni el owner del servidor ni un administrador pueden hacerlo por él).
  const canManage = Boolean(user?.id) && thread.ownerId === user?.id;
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState(thread.name);
  const nameInputRef = useRef<HTMLInputElement>(null);
  // Enter y el blur posterior no deben mandar dos PATCH.
  const renameInFlight = useRef(false);
  // Escape cancela: el blur que dispara al desmontar el input no debe guardar.
  const renameCancelled = useRef(false);

  useEffect(() => {
    if (isRenaming) nameInputRef.current?.select();
  }, [isRenaming]);

  // Cada renombre queda como aviso dentro del hilo, como en Discord.
  // Igual con resolver, destacar una respuesta y reabrir el hilo.
  const threadEvents = useMemo<ChannelSystemEvent[]>(
    () => [
      ...(thread.renames ?? []).map((rename): ChannelSystemEvent => ({
        id: `thread-rename:${rename.id}`,
        kind: 'thread-renamed',
        createdAt: rename.createdAt,
        actorId: rename.actorId,
        threadName: rename.name,
      })),
      ...(thread.resolutionEvents ?? []).map((event): ChannelSystemEvent => {
        const base = {
          id: `thread-resolution:${event.id}`,
          createdAt: event.createdAt,
          actorId: event.actorId,
        };
        if (event.kind === 'ANSWER_ACCEPTED' && event.messageId)
          return { ...base, kind: 'thread-answer-accepted', messageId: event.messageId };
        return { ...base, kind: event.kind === 'REOPENED' ? 'thread-reopened' : 'thread-resolved' };
      }),
    ],
    [thread.renames, thread.resolutionEvents],
  );

  const startRenaming = () => {
    renameCancelled.current = false;
    setDraftName(thread.name);
    setError(null);
    setIsRenaming(true);
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (renameInFlight.current || renameCancelled.current) return;
    const name = draftName.trim();
    if (!name || name === thread.name) {
      setIsRenaming(false);
      return;
    }
    renameInFlight.current = true;
    setIsSaving(true);
    setError(null);
    try {
      onUpdated(await serversApi.updateThread(serverId, thread.id, { name }));
      setIsRenaming(false);
    } catch (caught) {
      setError(getUserErrorMessage(caught, 'No se pudo renombrar el hilo.'));
    } finally {
      renameInFlight.current = false;
      setIsSaving(false);
    }
  };

  // Estilo Stack Overflow: quien inició el hilo lo marca como resuelto y puede
  // destacar el mensaje que lo resolvió (destacarlo también lo deja resuelto).
  const updateResolution = async (input: UpdateThreadInput, fallback: string) => {
    setIsSaving(true);
    setError(null);
    try {
      onUpdated(await serversApi.updateThread(serverId, thread.id, input));
    } catch (caught) {
      setError(getUserErrorMessage(caught, fallback));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleResolved = () =>
    void updateResolution(
      { resolved: !thread.resolved },
      thread.resolved ? 'No se pudo reabrir el hilo.' : 'No se pudo marcar el hilo como resuelto.',
    );

  const toggleAcceptedAnswer = (message: Message) => {
    if (isSaving) return;
    const accepted = thread.acceptedMessageId === message.messageId;
    void updateResolution(
      { acceptedMessageId: accepted ? null : message.messageId },
      accepted ? 'No se pudo quitar la respuesta.' : 'No se pudo marcar la respuesta.',
    );
  };

  const toggleArchived = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const updated = await serversApi.updateThread(serverId, thread.id, {
        archived: !thread.archived,
      });
      onUpdated(updated);
      if (updated.archived) onClose();
    } catch (caught) {
      setError(getUserErrorMessage(caught, 'No se pudo archivar el hilo.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <aside className="fixed inset-0 z-40 flex min-h-0 flex-col border-white/10 bg-surface md:static md:z-auto md:w-[380px] md:shrink-0 md:border-l">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/5 bg-surface-header/95 px-4 py-3 backdrop-blur-xl">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-500/15 text-primary-300">
          <Icon name="thread" />
        </span>
        <div className="min-w-0 flex-1">
          {isRenaming ? (
            <form onSubmit={(event) => void rename(event)}>
              <input
                aria-label="Nombre del hilo"
                className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[15px] font-bold text-fg outline-none focus:border-primary-400"
                disabled={isSaving}
                maxLength={100}
                onBlur={(event) => void rename(event)}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    renameCancelled.current = true;
                    setIsRenaming(false);
                  }
                }}
                ref={nameInputRef}
                value={draftName}
              />
            </form>
          ) : canManage ? (
            <button
              className="block max-w-full truncate text-left text-[15px] font-bold hover:underline"
              onClick={startRenaming}
              title="Renombrar hilo"
              type="button"
            >
              {thread.name}
            </button>
          ) : (
            <h2 className="truncate text-[15px] font-bold">{thread.name}</h2>
          )}
          <p className="truncate text-[11px] text-fg-subtle">
            Hilo en #{parentChannel.name}
            {thread.archived ? ' · Archivado' : ''}
            {thread.resolved && <span className="text-success-300"> · Resuelto</span>}
          </p>
        </div>
        {canManage && !isRenaming && (
          <IconButton
            disabled={isSaving}
            icon="pencil"
            label="Renombrar hilo"
            onClick={startRenaming}
            variant="soft"
          />
        )}
        {canManage && (
          <IconButton
            aria-pressed={thread.resolved}
            disabled={isSaving}
            icon="check"
            label={thread.resolved ? 'Reabrir hilo' : 'Marcar como resuelto'}
            onClick={toggleResolved}
            variant="soft"
          />
        )}
        {canManage && (
          <IconButton
            disabled={isSaving}
            icon={thread.archived ? 'thread' : 'archive'}
            label={thread.archived ? 'Desarchivar hilo' : 'Archivar hilo'}
            onClick={() => void toggleArchived()}
            variant="soft"
          />
        )}
        <IconButton icon="x" label="Cerrar hilo" onClick={onClose} variant="soft" />
      </header>

      {error && (
        <div
          className="shrink-0 border-b border-danger-400/15 bg-danger-500/5 px-4 py-2 text-xs text-danger-300"
          role="alert"
        >
          {error}
        </div>
      )}

      {thread.archived && (
        <div className="shrink-0 border-b border-warning-400/15 bg-warning-500/5 px-4 py-2 text-xs text-warning-300">
          Este hilo está archivado. Solo quien lo inició puede desarchivarlo.
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <ChannelView
          channel={thread}
          channelId={thread.id}
          initialMessageId={initialMessageId}
          key={`${serverId}:${thread.id}:${initialMessageId ?? ''}`}
          serverId={serverId}
          serverName={serverName}
          systemEvents={threadEvents}
          acceptedAnswerId={thread.acceptedMessageId}
          onToggleAcceptedAnswer={canManage ? toggleAcceptedAnswer : undefined}
        />
      </div>
    </aside>
  );
}
