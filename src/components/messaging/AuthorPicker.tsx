import { useEffect, useId, useRef, useState } from 'react';
import type { PublicUser } from '@discordia/core';

function AuthorAvatar({ name, url }: { name: string; url?: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="member-avatar" aria-hidden="true">
      {url && !failed ? (
        <img alt="" src={url} onError={() => setFailed(true)} />
      ) : (
        name.trim().slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

export function AuthorPicker({
  ids,
  profiles,
  value,
  onChange,
  loading,
}: {
  ids: string[];
  profiles: Record<string, PublicUser>;
  value: string;
  onChange: (id: string) => void;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popupId = useId();
  const name = (id: string) => profiles[id]?.name ?? `Usuario ${id.slice(0, 8)}`;
  const visible = ids.filter((id) =>
    name(id).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
    trigger.current?.focus();
  };

  return (
    <div
      className="author-picker"
      ref={container}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span className="author-picker-label">Autor</span>
      <button
        type="button"
        className="author-picker-trigger member-row"
        ref={trigger}
        aria-label="Elegir autor"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        onClick={() => {
          setQuery('');
          setOpen(!open);
        }}
      >
        {value ? (
          <AuthorAvatar
            key={`${value}:${profiles[value]?.avatar_url}`}
            name={name(value)}
            url={profiles[value]?.avatar_url}
          />
        ) : (
          <span className="member-avatar" aria-hidden="true">
            @
          </span>
        )}
        <span className="member-identity member-name">
          {value ? name(value) : 'Todos los autores'}
        </span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div
          className="author-picker-popup"
          role="dialog"
          aria-label="Filtrar por autor"
          id={popupId}
        >
          <input
            ref={input}
            type="search"
            aria-label="Buscar autor"
            placeholder="Buscar por nombre..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
          <ul className="members-list author-picker-list" aria-label="Autores">
            <li>
              <button
                type="button"
                className="member-row author-picker-option"
                aria-pressed={!value}
                onClick={() => choose('')}
              >
                <span className="member-avatar" aria-hidden="true">
                  @
                </span>
                <span className="member-identity member-name">Todos los autores</span>
                {!value && <span aria-hidden="true">✓</span>}
              </button>
            </li>
            {visible.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className="member-row author-picker-option"
                  aria-pressed={value === id}
                  onClick={() => choose(id)}
                >
                  <AuthorAvatar
                    key={`${id}:${profiles[id]?.avatar_url}`}
                    name={name(id)}
                    url={profiles[id]?.avatar_url}
                  />
                  <span className="member-identity member-name">{name(id)}</span>
                  {value === id && <span aria-hidden="true">✓</span>}
                </button>
              </li>
            ))}
          </ul>
          {loading && (
            <p className="search-hint" role="status">
              Cargando autores…
            </p>
          )}
          {!loading && !visible.length && <p className="search-hint">No se encontraron autores.</p>}
        </div>
      )}
    </div>
  );
}
