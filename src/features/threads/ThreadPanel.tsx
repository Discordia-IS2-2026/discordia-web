import { useState } from 'react';

import { getUserErrorMessage, serversApi, useAuth } from '@discordia/core';
import type { Channel, ThreadChannel } from '@discordia/core';

import { ChannelView } from '../chat/ChannelView';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';

interface ThreadPanelProps {
  serverId: string;
  serverName?: string;
  parentChannel: Channel;
  thread: ThreadChannel;
  onClose: () => void;
  onUpdated: (thread: ThreadChannel) => void;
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
}: ThreadPanelProps) {
  const { user } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = thread.ownerId === user?.id;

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
          <h2 className="truncate text-[15px] font-bold">{thread.name}</h2>
          <p className="truncate text-[11px] text-fg-subtle">
            Hilo en #{parentChannel.name}
            {thread.archived ? ' · Archivado' : ''}
          </p>
        </div>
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
          Este hilo está archivado. Solo el autor o un administrador pueden desarchivarlo.
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <ChannelView
          channel={thread}
          channelId={thread.id}
          key={`${serverId}:${thread.id}`}
          serverId={serverId}
          serverName={serverName}
        />
      </div>
    </aside>
  );
}
