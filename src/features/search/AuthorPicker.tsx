import { useEffect, useId, useRef, useState } from 'react';

import type { PublicUser } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

const option =
  'flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm transition-colors hover:bg-white/5 aria-pressed:bg-primary-500/15 aria-pressed:text-primary-200';
const everyone = (
  <span
    aria-hidden="true"
    className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/5 text-xs text-fg-muted"
  >
    @
  </span>
);

/** Filtro de autor de la búsqueda: un chip que abre una lista con buscador. */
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
  const name = (id: string) => profiles[id]?.name?.trim() || 'Usuario desconocido';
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
      className="relative"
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
      <button
        type="button"
        className={cx(
          'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
          value ? 'bg-primary-500/10 text-primary-300' : 'bg-white/5 text-fg-muted hover:text-fg',
        )}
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
        <span>de:</span>
        <span>{value ? name(value) : 'todos'}</span>
        <Icon name="chevron" size={12} />
      </button>
      {open && (
        <div
          className="absolute top-full left-0 z-30 mt-2 w-64 animate-card-in rounded-2xl border border-white/10 bg-surface-raised p-2 shadow-2xl"
          role="dialog"
          aria-label="Filtrar por autor"
          id={popupId}
        >
          <input
            className="field-compact mb-2 w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-fg outline-none placeholder:text-fg-faint"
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
          <ul aria-label="Autores" className="max-h-60 overflow-y-auto">
            <li>
              <button
                type="button"
                className={option}
                aria-pressed={!value}
                onClick={() => choose('')}
              >
                {everyone}
                <span className="flex-1">Todos los autores</span>
                {!value && <Icon name="check" size={14} />}
              </button>
            </li>
            {visible.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className={option}
                  aria-pressed={value === id}
                  onClick={() => choose(id)}
                >
                  <Avatar
                    className="h-6 w-6 rounded-full text-[10px]"
                    id={id}
                    name={name(id)}
                    size="sm"
                    src={profiles[id]?.avatar_url}
                  />
                  <span className="flex-1 truncate">{name(id)}</span>
                  {value === id && <Icon name="check" size={14} />}
                </button>
              </li>
            ))}
          </ul>
          {loading && (
            <p className="px-2 py-1 text-xs text-fg-subtle" role="status">
              Cargando autores…
            </p>
          )}
          {!loading && !visible.length && (
            <p className="px-2 py-1 text-xs text-fg-subtle">No se encontraron autores.</p>
          )}
        </div>
      )}
    </div>
  );
}
