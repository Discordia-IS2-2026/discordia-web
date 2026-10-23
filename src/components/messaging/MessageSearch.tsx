import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMessageSearch, useSearchMembers, useUserProfiles } from '@discordia/core';
import type { Channel, MessageSearchFilters } from '@discordia/core';
import { AuthorPicker } from './AuthorPicker';

export function MessageSearchPanel({
  serverId,
  channels,
  initialText = '',
  initialAuthorId = '',
  hideTextInput = false,
  onSearch,
}: {
  serverId: string;
  channels: Channel[];
  initialText?: string;
  initialAuthorId?: string;
  hideTextInput?: boolean;
  onSearch?: (filters: MessageSearchFilters) => void;
}) {
  const [text, setText] = useState(initialText);
  const [authorId, setAuthorId] = useState(initialAuthorId);
  const search = useMessageSearch(serverId);
  const runSearch = search.search;
  useEffect(() => {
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
  const authorName = (id: string) => profiles[id]?.name ?? `Usuario ${id.slice(0, 8)}`;

  return (
    <section className="message-search-panel" aria-label="Búsqueda de mensajes del servidor">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() || authorId) {
            const filters = { q: text.trim() || undefined, authorId: authorId || undefined };
            if (onSearch) onSearch(filters);
            else void search.search(filters);
          }
        }}
      >
        {!hideTextInput && (
          <label>
            Texto del mensaje
            <input
              type="search"
              maxLength={200}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Buscar en este servidor"
            />
          </label>
        )}
        <AuthorPicker
          ids={authorIds}
          profiles={profiles}
          value={authorId}
          onChange={setAuthorId}
          loading={members.loading}
        />
        <button type="submit" className="primary-button" disabled={!text.trim() && !authorId}>
          {hideTextInput ? 'Aplicar filtro' : 'Buscar'}
        </button>
      </form>
      {members.loading && <p className="search-hint">Cargando autores…</p>}
      {members.error && <p className="search-hint">{members.error}</p>}
      {search.loading && <p role="status">Buscando mensajes…</p>}
      {search.error && (
        <div role="alert">
          {search.error}{' '}
          <button type="button" onClick={() => void search.retry()}>
            Reintentar
          </button>
        </div>
      )}
      {!search.filters && (
        <p className="search-hint">
          {hideTextInput
            ? 'Escribí en el buscador superior o elegí un autor.'
            : 'Buscá por texto, autor o ambos.'}
        </p>
      )}
      {search.filters && !search.loading && !search.error && search.items.length === 0 && (
        <p role="status">No se encontraron mensajes.</p>
      )}
      <ol className="message-search-results" aria-label="Resultados de búsqueda">
        {search.items.map((item) => (
          <li key={item.messageId}>
            <div className="search-result-meta">
              <strong>{authorName(item.authorId)}</strong>
              <span>
                #{channels.find((channel) => channel.id === item.channelId)?.name ?? 'Canal'}
              </span>
              <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
              {item.edited && <span>Editado</span>}
            </div>
            <p>{item.content}</p>
            <Link to={`/servers/${serverId}/channels/${item.channelId}`}>Abrir canal</Link>
          </li>
        ))}
      </ol>
      {search.nextCursor && (
        <button type="button" disabled={search.loading} onClick={() => void search.loadMore()}>
          Cargar más resultados
        </button>
      )}
    </section>
  );
}
