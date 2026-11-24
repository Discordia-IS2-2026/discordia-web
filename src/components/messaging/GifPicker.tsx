import { useCallback, useEffect, useRef, useState } from 'react';

import { gifErrorFromApi, gifsApi } from '@discordia/core';
import type { Gif } from '@discordia/core';

import { useReducedMotion } from '../../ui/useReducedMotion';

interface GifPickerProps {
  onSelect: (gif: Gif) => void;
  /** Cierra el selector (p. ej. con la tecla Escape). */
  onClose: () => void;
  /** Dentro de otro popup (pestaña del composer): sin borde ni rol de diálogo. */
  embedded?: boolean;
}

/** Espera entre teclas antes de buscar: la cuota de GIPHY es de toda la app. */
export const GIF_SEARCH_DEBOUNCE_MS = 350;
/** A cuántos px del final de la lista se pide la página siguiente. */
const LOAD_MORE_THRESHOLD_PX = 160;

interface GifListState {
  query: string;
  results: Gif[];
  next: number | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  loadingMore: boolean;
}

const initialState = (query: string): GifListState => ({
  query,
  results: [],
  next: null,
  status: 'loading',
  error: null,
  loadingMore: false,
});

const fetchPage = (query: string, offset: number, signal?: AbortSignal) =>
  query ? gifsApi.search(query, offset, signal) : gifsApi.trending(offset, signal);

const errorText = (error: unknown) =>
  gifErrorFromApi(error)?.message ?? 'No se pudieron cargar los GIFs.';

function GifTile({ gif, onSelect }: { gif: Gif; onSelect: (gif: Gif) => void }) {
  const reducedMotion = useReducedMotion();
  return (
    <button
      aria-label={gif.title}
      className="group relative block h-28 w-full overflow-hidden rounded-lg bg-field focus-visible:outline-2 focus-visible:outline-primary-300"
      onClick={() => onSelect(gif)}
      title={gif.title}
      type="button"
    >
      {reducedMotion ? (
        <img alt="" className="h-full w-full object-cover" loading="lazy" src={gif.stillUrl} />
      ) : (
        <video
          aria-hidden="true"
          autoPlay
          className="h-full w-full object-cover"
          loop
          muted
          playsInline
          poster={gif.stillUrl}
          src={gif.previewUrl}
        />
      )}
      <span className="pointer-events-none absolute inset-0 rounded-lg ring-2 ring-transparent transition group-hover:ring-primary-400" />
    </button>
  );
}

/** Selector de GIFs de GIPHY: tendencias, búsqueda y scroll infinito. */
export function GifPicker({ onSelect, onClose, embedded = false }: GifPickerProps) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState<GifListState>(() => initialState(''));
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<AbortController | null>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // Busca recién cuando se deja de escribir.
  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query) return;
    const timer = window.setTimeout(() => setQuery(trimmed), GIF_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [input, query]);

  // Primera página de cada búsqueda (o de tendencias, sin texto).
  useEffect(() => {
    const controller = new AbortController();
    moreRef.current?.abort();
    setState(initialState(query));
    bodyRef.current?.scrollTo?.({ top: 0 });
    fetchPage(query, 0, controller.signal)
      .then((page) => {
        setState((current) =>
          current.query === query
            ? { ...current, results: page.results, next: page.next, status: 'ready' }
            : current,
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState((current) =>
          current.query === query
            ? { ...current, status: 'error', error: errorText(error) }
            : current,
        );
      });
    return () => controller.abort();
  }, [query]);

  const loadMore = useCallback(() => {
    if (state.status !== 'ready' || state.loadingMore || state.next === null) return;
    const { query: forQuery, next } = state;
    const controller = new AbortController();
    moreRef.current = controller;
    setState((current) => ({ ...current, loadingMore: true }));
    fetchPage(forQuery, next, controller.signal)
      .then((page) => {
        setState((current) => {
          if (current.query !== forQuery) return current;
          // GIPHY a veces repite un GIF entre páginas.
          const seen = new Set(current.results.map((gif) => gif.id));
          return {
            ...current,
            results: [...current.results, ...page.results.filter((gif) => !seen.has(gif.id))],
            next: page.next,
            loadingMore: false,
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // Sin página siguiente: queda lo que ya se ve.
        setState((current) =>
          current.query === forQuery ? { ...current, next: null, loadingMore: false } : current,
        );
      });
  }, [state]);

  useEffect(() => () => moreRef.current?.abort(), []);

  const heading = query ? `Resultados para “${query}”` : 'Tendencias';

  return (
    <div
      aria-label={embedded ? undefined : 'Selector de GIFs'}
      className={embedded ? 'emoji-picker is-embedded' : 'emoji-picker'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      role={embedded ? undefined : 'dialog'}
    >
      <div className="emoji-picker-search">
        <input
          aria-label="Buscar GIFs"
          maxLength={50}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Buscar en GIPHY"
          ref={searchRef}
          type="search"
          value={input}
        />
      </div>
      <div
        className="emoji-picker-body"
        data-testid="gif-picker-body"
        onScroll={(event) => {
          const el = event.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_THRESHOLD_PX) loadMore();
        }}
        ref={bodyRef}
        style={{ height: 330 }}
      >
        <p className="emoji-picker-heading">{heading}</p>
        {state.status === 'loading' ? (
          <p className="emoji-picker-empty" role="status">
            Cargando GIFs…
          </p>
        ) : state.status === 'error' ? (
          <p className="emoji-picker-empty" role="alert">
            {state.error}
          </p>
        ) : state.results.length === 0 ? (
          <p className="emoji-picker-empty">No encontramos GIFs para “{query}”.</p>
        ) : (
          <ul aria-label={heading} className="grid grid-cols-2 gap-1.5">
            {state.results.map((gif) => (
              <li key={gif.id}>
                <GifTile gif={gif} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        )}
        {state.status === 'ready' && state.next !== null && (
          <button
            className="mt-2 w-full rounded-lg py-1.5 text-xs font-semibold text-fg-subtle transition hover:bg-white/5 hover:text-fg disabled:opacity-50"
            disabled={state.loadingMore}
            onClick={loadMore}
            type="button"
          >
            {state.loadingMore ? 'Cargando…' : 'Ver más'}
          </button>
        )}
      </div>
      {/* Atribución que exigen los términos de GIPHY. */}
      <p className="border-t border-field px-3 py-1.5 text-right text-[10px] font-semibold tracking-wide text-fg-faint">
        Powered by GIPHY
      </p>
    </div>
  );
}
