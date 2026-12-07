import { useMemo, useState } from 'react';

import { useThreadUnread } from '@discordia/core';
import type { ThreadChannel } from '@discordia/core';

import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { ThreadUnreadIndicator } from './ThreadUnread';

interface ThreadListModalProps {
  channelName: string;
  threads: ThreadChannel[];
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  onSelect: (thread: ThreadChannel) => void;
}

/** Lista de hilos activos y archivados del canal, como el navegador de hilos. */
export function ThreadListModal({
  channelName,
  threads,
  isLoading,
  error,
  onClose,
  onRetry,
  onSelect,
}: ThreadListModalProps) {
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const active = useMemo(() => threads.filter((thread) => !thread.archived), [threads]);
  const archived = useMemo(() => threads.filter((thread) => thread.archived), [threads]);
  const visible = tab === 'active' ? active : archived;

  return (
    <Modal labelledBy="thread-list-title" onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold" id="thread-list-title">
            Hilos de #{channelName}
          </h2>
          <p className="mt-1 text-sm text-fg-subtle">
            Conversaciones aparte para no cortar el canal principal.
          </p>
        </div>
        <Icon className="text-fg-subtle" name="thread" size={24} />
      </div>

      <div
        aria-label="Filtrar hilos"
        className="mt-4 flex gap-1 rounded-xl bg-white/5 p-1"
        role="tablist"
      >
        {(
          [
            ['active', `Activos (${active.length})`],
            ['archived', `Archivados (${archived.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-selected={tab === value}
            className={
              tab === value
                ? 'flex-1 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-fg'
                : 'flex-1 rounded-lg px-3 py-2 text-xs font-semibold text-fg-subtle hover:text-fg'
            }
            key={value}
            onClick={() => setTab(value)}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 max-h-[50vh] min-h-24 overflow-y-auto">
        {isLoading ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-fg-subtle">
            <Spinner /> Cargando hilos…
          </p>
        ) : error ? (
          <div className="grid justify-items-center gap-2 py-6 text-center" role="alert">
            <p className="text-sm text-danger-300">{error}</p>
            <Button onClick={onRetry} size="sm" variant="secondary">
              Reintentar
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            className="py-8"
            description={
              tab === 'active'
                ? 'Creá un hilo desde el menú de un mensaje.'
                : 'Los hilos archivados aparecen acá.'
            }
            icon="thread"
            title={tab === 'active' ? 'No hay hilos activos' : 'No hay hilos archivados'}
          />
        ) : (
          <ul className="space-y-1">
            {visible.map((thread) => (
              <li key={thread.id}>
                <button
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none"
                  onClick={() => onSelect(thread)}
                  type="button"
                >
                  <span
                    className={
                      thread.resolved
                        ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-success-500/10 text-success-300'
                        : 'grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-500/10 text-primary-300'
                    }
                  >
                    <Icon name={thread.resolved ? 'check' : 'thread'} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <ThreadName name={thread.name} threadId={thread.id} />
                    <span className="block text-[11px] text-fg-faint">
                      Creado el {new Date(thread.createdAt).toLocaleDateString()}
                      {thread.archived ? ' · Archivado' : ''}
                      {thread.resolved && <span className="text-success-300"> · Resuelto</span>}
                    </span>
                  </span>
                  <ThreadUnreadIndicator threadId={thread.id} />
                </button>
              </li>
            ))}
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

/** Nombre del hilo; en negrita fuerte si tiene mensajes sin leer, como un canal. */
function ThreadName({ threadId, name }: { threadId: string; name: string }) {
  const { unread } = useThreadUnread(threadId);
  return (
    <span
      className={`block truncate text-sm ${unread ? 'font-extrabold text-fg' : 'font-semibold'}`}
    >
      {name}
    </span>
  );
}
