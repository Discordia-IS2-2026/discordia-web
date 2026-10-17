import { useEffect, useMemo, useRef, useState } from 'react';

import { EmojiCategoryIcon } from './EmojiCategoryIcon';
import type { EmojiTabKey } from './EmojiCategoryIcon';
import { EMOJIS, EMOJI_CATEGORIES } from './emojiData';
import type { EmojiEntry } from './emojiData';

interface EmojiPickerProps {
  /** Emojis usados recientemente, para la pestaña "Reciente". */
  recentEmojis: string[];
  onSelect: (emoji: string) => void;
  /** Cierra el selector (p. ej. con la tecla Escape). */
  onClose: () => void;
}

const MAX_RESULTS = 300;

/** Normaliza para buscar sin distinguir mayúsculas ni acentos. */
const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const CATEGORY_LABELS: Record<EmojiTabKey, string> = {
  recent: 'Usados recientemente',
  smileys: 'Emoticonos y emoción',
  people: 'Personas y cuerpo',
  nature: 'Animales y naturaleza',
  food: 'Comida y bebida',
  activities: 'Actividades',
  travel: 'Viajes y lugares',
  objects: 'Objetos',
  symbols: 'Símbolos',
  flags: 'Banderas',
};

/**
 * Selector de emojis completo, inspirado en el de Discord: buscador, pestañas
 * por categoría y una rejilla con todos los emojis (o los resultados de la
 * búsqueda).
 */
export function EmojiPicker({ recentEmojis, onSelect, onClose }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<EmojiTabKey>(
    recentEmojis.length > 0 ? 'recent' : 'smileys',
  );
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const normalizedQuery = normalize(query);
  const isSearching = normalizedQuery.length > 0;

  const tabs = useMemo<EmojiTabKey[]>(
    () =>
      recentEmojis.length > 0
        ? ['recent', ...EMOJI_CATEGORIES.map((c) => c.key)]
        : EMOJI_CATEGORIES.map((c) => c.key),
    [recentEmojis.length],
  );

  const recentEntries = useMemo(() => {
    const byEmoji = new Map(EMOJIS.map((entry) => [entry.emoji, entry]));
    return recentEmojis
      .map(
        (emoji) =>
          byEmoji.get(emoji) ?? { emoji, label: emoji, keywords: '', group: 'symbols' as const },
      )
      .filter(Boolean);
  }, [recentEmojis]);

  const searchResults = useMemo<EmojiEntry[]>(() => {
    if (!isSearching) return [];
    const matches: EmojiEntry[] = [];
    for (const entry of EMOJIS) {
      if (
        normalize(entry.label).includes(normalizedQuery) ||
        normalize(entry.keywords).includes(normalizedQuery) ||
        entry.emoji.includes(normalizedQuery)
      ) {
        matches.push(entry);
        if (matches.length >= MAX_RESULTS) break;
      }
    }
    return matches;
  }, [isSearching, normalizedQuery]);

  const visible: EmojiEntry[] = isSearching
    ? searchResults
    : activeTab === 'recent'
      ? recentEntries
      : EMOJIS.filter((entry) => entry.group === activeTab);

  const heading = isSearching ? `Resultados para “${query.trim()}”` : CATEGORY_LABELS[activeTab];

  return (
    <div
      aria-label="Selector de emojis"
      className="emoji-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      role="dialog"
    >
      <div className="emoji-picker-search">
        <input
          aria-label="Buscar emoji"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar emoji"
          ref={searchRef}
          type="search"
          value={query}
        />
      </div>

      <div aria-label="Categorías" className="emoji-picker-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            aria-label={CATEGORY_LABELS[tab]}
            aria-selected={!isSearching && activeTab === tab}
            className={`emoji-tab${!isSearching && activeTab === tab ? ' active' : ''}`}
            key={tab}
            onClick={() => {
              setActiveTab(tab);
              setQuery('');
            }}
            role="tab"
            title={CATEGORY_LABELS[tab]}
            type="button"
          >
            <EmojiCategoryIcon tab={tab} />
          </button>
        ))}
      </div>

      <div className="emoji-picker-body">
        <p className="emoji-picker-heading">{heading}</p>
        {visible.length === 0 ? (
          <p className="emoji-picker-empty">
            {isSearching ? 'No se encontraron emojis.' : 'Todavía no usaste reacciones.'}
          </p>
        ) : (
          <div className="emoji-grid" role="listbox" aria-label={heading}>
            {visible.map((entry, index) => (
              <button
                aria-label={entry.label}
                className="emoji-option"
                key={`${entry.emoji}-${index}`}
                onClick={() => onSelect(entry.emoji)}
                role="option"
                title={entry.label}
                type="button"
              >
                <span aria-hidden="true">{entry.emoji}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
