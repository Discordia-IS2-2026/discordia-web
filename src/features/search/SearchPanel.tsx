import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { useMessageSearch, useSearchMembers, useUserProfiles } from '@discordia/core';
import type { Channel, MessageSearchFilters } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { TextField } from '../../ui/TextField';
import { AuthorPicker } from './AuthorPicker';

interface SearchPanelProps {
  serverId: string;
  channels: Channel[];
  initialText?: string;
  initialAuthorId?: string;
  /** Aplica los filtros (los guarda en la URL); sin esto, busca directamente. */
  onSearch?: (filters: MessageSearchFilters) => void;
  /** Panel desplegable en pantallas chicas. */
  overlay?: boolean;
}

/** Búsqueda de mensajes del servidor por texto y autor, a la derecha del chat. */
export function SearchPanel({
  serverId,
  channels,
  initialText = '',
  initialAuthorId = '',
  onSearch,
  overlay = false,
}: SearchPanelProps) {
  const { pathname } = useLocation();
  const [text, setText] = useState(initialText);
  const [authorId, setAuthorId] = useState(initialAuthorId);
  const search = useMessageSearch(serverId);
  const runSearch = search.search;
  useEffect(() => {
    setText(initialText);
    if (initialText.trim() || initialAuthorId)
      void runSearch({
        q: initialText.trim() || undefined,
        authorId: initialAuthorId || undefined,
      });
  }, [initialText, initialAuthorId, runSearch]);

  const members = useSearchMembers(serverId);
  const authorIds = [
    ...new Set([
      ...members.ids,
      ...search.items.map((item) => item.authorId),
      ...(authorId ? [authorId] : []),
    ]),
  ];
  const profiles = useUserProfiles(authorIds);
  const authorName = (id: string) => profiles[id]?.name?.trim() || 'Usuario desconocido';
  const channelName = (id: string) =>
    channels.find((channel) => channel.id === id)?.name ?? 'canal';
  const canApply = Boolean(text.trim() || authorId);

  return (
    <aside
      aria-label="Búsqueda de mensajes del servidor"
      className={cx(
        'flex w-full max-w-[var(--spacing-search-panel)] shrink-0 flex-col border-l border-white/10 bg-surface-panel',
        overlay
          ? 'absolute inset-y-0 right-0 z-30 animate-drawer-right shadow-2xl'
          : 'w-search-panel',
      )}
    >
      <div className="flex h-header shrink-0 items-center justify-between border-b border-white/5 px-4">
        <div>
          <p className="font-bold">Resultados</p>
          <p className="text-xs text-fg-subtle" role="status">
            {search.loading
              ? 'Buscando mensajes…'
              : search.filters
                ? `${search.items.length}${search.nextCursor ? '+' : ''} mensajes`
                : 'Buscá por texto, autor o ambos'}
          </p>
        </div>
        <Link
          aria-label="Cerrar búsqueda"
          className="text-fg-muted transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          to={pathname}
        >
          <Icon name="x" />
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <form
          className="mb-4 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canApply) return;
            const filters = { q: text.trim() || undefined, authorId: authorId || undefined };
            if (onSearch) onSearch(filters);
            else void search.search(filters);
          }}
        >
          <TextField
            compact
            hideLabel
            icon="search"
            label="Texto a buscar"
            maxLength={200}
            onChange={(event) => setText(event.target.value)}
            placeholder="Buscar en este servidor"
            type="search"
            value={text}
          />
          <div className="flex flex-wrap items-center gap-2">
            <AuthorPicker
              ids={authorIds}
              loading={members.loading}
              onChange={setAuthorId}
              profiles={profiles}
              value={authorId}
            />
            <Button className="ml-auto" disabled={!canApply} size="sm" type="submit">
              Aplicar filtro
            </Button>
          </div>
        </form>

        {members.error && <p className="mb-2 text-xs text-fg-subtle">{members.error}</p>}
        {search.loading && search.items.length === 0 && (
          <p className="flex items-center gap-2 py-6 text-sm text-fg-subtle">
            <Spinner /> Buscando…
          </p>
        )}
        {search.error && (
          <div className="rounded-xl bg-danger-500/10 p-3 text-sm text-danger-300" role="alert">
            {search.error}{' '}
            <button
              className="font-semibold underline"
              onClick={() => void search.retry()}
              type="button"
            >
              Reintentar
            </button>
          </div>
        )}
        {search.filters && !search.loading && !search.error && search.items.length === 0 && (
          <EmptyState
            description="Probá con otros términos."
            icon="search"
            title="No se encontraron mensajes."
          />
        )}

        <ol aria-label="Resultados de búsqueda" className="space-y-3">
          {search.items.map((item) => (
            <li
              className="relative flex animate-enter items-start gap-3 rounded-2xl border border-white/5 bg-surface-header p-3 transition-colors focus-within:border-primary-400/30 hover:border-primary-400/30"
              key={item.messageId}
            >
              <Avatar
                id={item.authorId}
                name={authorName(item.authorId)}
                size="sm"
                src={profiles[item.authorId]?.avatar_url}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm">{authorName(item.authorId)}</strong>
                  <span className="text-[10px] text-fg-faint">
                    en #{channelName(item.channelId)}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-5 break-words text-fg-muted">{item.content}</p>
                <p className="mt-2 flex gap-2 text-[10px] text-fg-faint">
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
                  {item.edited && <span>Editado</span>}
                </p>
                {/* El link cubre la tarjeta entera: el contenido sigue legible para lectores. */}
                <Link
                  className="mt-1 inline-block text-xs font-semibold text-primary-300 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none"
                  to={`/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(item.channelId)}?messageId=${encodeURIComponent(item.messageId)}`}
                >
                  Ver mensaje
                </Link>
              </div>
            </li>
          ))}
        </ol>
        {search.nextCursor && (
          <div className="mt-4 flex justify-center">
            <Button
              loading={search.loading}
              onClick={() => void search.loadMore()}
              size="sm"
              variant="secondary"
            >
              Cargar más resultados
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
