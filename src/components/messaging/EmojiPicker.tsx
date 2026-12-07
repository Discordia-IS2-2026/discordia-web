import { useEffect, useMemo, useRef, useState } from 'react';

import { formatCustomEmojiToken, parseCustomEmojiToken } from '@discordia/core';

import { EmojiCategoryIcon } from './EmojiCategoryIcon';
import type { EmojiTabKey } from './EmojiCategoryIcon';
import { EMOJIS, EMOJI_CATEGORIES } from './emojiData';
import type { EmojiEntry } from './emojiData';
import { isCustomEmojiLocked } from '../../features/premium/customEmojis';
import type { CustomEmoji, CustomEmojiPickerOptions } from '../../features/premium/customEmojis';
import { Icon } from '../../ui/Icon';

interface EmojiPickerProps {
  /** Emojis usados recientemente, para la pestaña "Reciente". */
  recentEmojis: string[];
  onSelect: (emoji: string) => void;
  /** Cierra el selector (p. ej. con la tecla Escape). */
  onClose: () => void;
  /** Emojis personalizados de los servidores; sin esto no hay pestaña. */
  custom?: CustomEmojiPickerOptions;
  /** Dentro de otro popup (pestaña del composer): sin borde ni rol de diálogo. */
  embedded?: boolean;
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
  custom: 'Emojis de tus servidores',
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
export function EmojiPicker({
  recentEmojis: allRecent,
  onSelect,
  onClose,
  custom,
  embedded = false,
}: EmojiPickerProps) {
  // Los personalizados no van en "Reciente": están en su pestaña, con su imagen.
  const recentEmojis = useMemo(
    () => allRecent.filter((emoji) => !parseCustomEmojiToken(emoji)),
    [allRecent],
  );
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

  const hasCustom = (custom?.emojis.length ?? 0) > 0;
  const tabs = useMemo<EmojiTabKey[]>(
    () => [
      ...(recentEmojis.length > 0 ? (['recent'] as const) : []),
      ...(hasCustom ? (['custom'] as const) : []),
      ...EMOJI_CATEGORIES.map((c) => c.key),
    ],
    [recentEmojis.length, hasCustom],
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

  const showingCustomTab = !isSearching && activeTab === 'custom';
  const customResults = useMemo<CustomEmoji[]>(() => {
    if (!custom) return [];
    if (isSearching)
      return custom.emojis.filter((emoji) => normalize(emoji.name).includes(normalizedQuery));
    return activeTab === 'custom' ? custom.emojis : [];
  }, [custom, isSearching, normalizedQuery, activeTab]);

  /** Bloqueado: cierra el selector y abre el modal premium. */
  const pickCustom = (emoji: CustomEmoji) => {
    if (!custom) return;
    if (isCustomEmojiLocked(emoji, custom.currentServerId, custom.isPremium)) {
      onClose();
      custom.onLocked();
      return;
    }
    // Viaja como `<:nombre:id>` (o `<a:...>`): messaging lo valida y lo guarda así.
    onSelect(formatCustomEmojiToken(emoji));
  };

  const visible: EmojiEntry[] = isSearching
    ? searchResults
    : activeTab === 'recent'
      ? recentEntries
      : activeTab === 'custom'
        ? []
        : EMOJIS.filter((entry) => entry.group === activeTab);
  const isEmpty = visible.length === 0 && customResults.length === 0;

  const heading = isSearching ? `Resultados para “${query.trim()}”` : CATEGORY_LABELS[activeTab];

  return (
    <div
      aria-label={embedded ? undefined : 'Selector de emojis'}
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
        {custom && customResults.length > 0 && (
          <CustomEmojiGroups
            emojis={customResults}
            isLocked={(emoji) =>
              isCustomEmojiLocked(emoji, custom.currentServerId, custom.isPremium)
            }
            onPick={pickCustom}
          />
        )}
        {showingCustomTab || (visible.length === 0 && !isEmpty) ? null : isEmpty ? (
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

/** Emojis personalizados agrupados por servidor, con candado si piden Premium. */
function CustomEmojiGroups({
  emojis,
  isLocked,
  onPick,
}: {
  emojis: CustomEmoji[];
  isLocked: (emoji: CustomEmoji) => boolean;
  onPick: (emoji: CustomEmoji) => void;
}) {
  const groups = new Map<string, CustomEmoji[]>();
  for (const emoji of emojis)
    groups.set(emoji.serverId, [...(groups.get(emoji.serverId) ?? []), emoji]);
  return (
    <>
      {[...groups.values()].map((items) => (
        <div className="emoji-custom-group" key={items[0].serverId}>
          <p className="emoji-custom-server">{items[0].serverName}</p>
          <div
            aria-label={`Emojis de ${items[0].serverName}`}
            className="emoji-grid"
            role="listbox"
          >
            {items.map((emoji) => {
              const locked = isLocked(emoji);
              const label = `:${emoji.name}:${emoji.animated ? ' (animado)' : ''}${locked ? ', requiere Premium' : ''}`;
              return (
                <button
                  aria-label={label}
                  className={`emoji-option emoji-custom${locked ? ' is-locked' : ''}`}
                  data-locked={locked || undefined}
                  aria-disabled={locked}
                  key={emoji.id}
                  onClick={() => onPick(emoji)}
                  role="option"
                  title={label}
                  type="button"
                >
                  <img alt="" className="emoji-custom-image" src={emoji.url} />
                  {locked && (
                    <span aria-hidden="true" className="emoji-lock">
                      <Icon name="lock" size={10} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
