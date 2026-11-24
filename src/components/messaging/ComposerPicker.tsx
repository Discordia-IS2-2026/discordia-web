import { useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';

import type { Gif } from '@discordia/core';

import { EmojiPicker } from './EmojiPicker';
import { GifPicker } from './GifPicker';
import { ServerEmojiPanel } from './ServerEmojiPanel';
import type { CustomEmojiPickerOptions } from '../../features/premium/customEmojis';
import { Icon } from '../../ui/Icon';
import { cx } from '../../ui/cx';

export type ComposerPickerTab = 'emoji' | 'custom' | 'gif';

interface ComposerPickerProps {
  tab: ComposerPickerTab;
  onTabChange: (tab: ComposerPickerTab) => void;
  recentEmojis: string[];
  custom: CustomEmojiPickerOptions;
  /** Inserta un emoji (unicode o `<:nombre:id>`) en el mensaje. */
  onInsertEmoji: (emoji: string) => void;
  /** Envía el GIF. Sin esto no hay pestaña de GIFs. */
  onSendGif?: (gif: Gif) => void;
  onClose: () => void;
}

const TAB_LABELS: Record<ComposerPickerTab, string> = {
  emoji: 'Emojis',
  custom: 'Personalizados',
  gif: 'GIFs',
};

/**
 * El popup del botón de emoji del composer, con tres pestañas como Discord:
 *
 * - **Emojis**: los estándar (con "Reciente" y búsqueda).
 * - **Personalizados**: los de tus servidores; el actual primero, los demás
 *   con candado sin Premium. Quien tiene permiso carga y elimina desde acá.
 * - **GIFs**: buscar y enviar (si el canal lo permite).
 *
 * Cada pestaña es el panel que ya existía (`EmojiPicker`, `ServerEmojiPanel`,
 * `GifPicker`) en modo `embedded`: sin su propio borde ni rol de diálogo.
 */
export function ComposerPicker({
  tab,
  onTabChange,
  recentEmojis,
  custom,
  onInsertEmoji,
  onSendGif,
  onClose,
}: ComposerPickerProps) {
  const ids = useId();
  const tabRefs = useRef<Partial<Record<ComposerPickerTab, HTMLButtonElement | null>>>({});
  const tabs: ComposerPickerTab[] = ['emoji', 'custom', ...(onSendGif ? (['gif'] as const) : [])];
  const active = tabs.includes(tab) ? tab : 'emoji';

  // Flechas izquierda/derecha entre pestañas (patrón ARIA de tabs).
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(tabs.indexOf(active) + step + tabs.length) % tabs.length];
    onTabChange(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div
      aria-label="Emojis y GIFs"
      className="emoji-picker composer-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      role="dialog"
    >
      <div
        aria-label="Tipo de contenido"
        className="composer-picker-tabs"
        onKeyDown={moveFocus}
        role="tablist"
      >
        {tabs.map((key) => (
          <button
            aria-controls={`${ids}-${key}`}
            aria-selected={active === key}
            className={cx('composer-picker-tab', active === key && 'active')}
            id={`${ids}-tab-${key}`}
            key={key}
            onClick={() => onTabChange(key)}
            ref={(node) => {
              tabRefs.current[key] = node;
            }}
            role="tab"
            tabIndex={active === key ? 0 : -1}
            type="button"
          >
            {key === 'emoji' && <Icon name="smile" size={16} />}
            {key === 'custom' && <Icon name="sparkles" size={16} />}
            {key === 'gif' && (
              <span aria-hidden="true" className="composer-picker-gif-glyph">
                GIF
              </span>
            )}
            <span>{TAB_LABELS[key]}</span>
          </button>
        ))}
      </div>

      <div
        aria-labelledby={`${ids}-tab-${active}`}
        className="composer-picker-panel"
        id={`${ids}-${active}`}
        role="tabpanel"
      >
        {active === 'emoji' && (
          // Sin `custom`: los personalizados tienen su propia pestaña.
          <EmojiPicker
            embedded
            onClose={onClose}
            onSelect={onInsertEmoji}
            recentEmojis={recentEmojis}
          />
        )}
        {active === 'custom' && (
          <ServerEmojiPanel custom={custom} embedded onClose={onClose} onSelect={onInsertEmoji} />
        )}
        {active === 'gif' && onSendGif && (
          <GifPicker embedded onClose={onClose} onSelect={onSendGif} />
        )}
      </div>
    </div>
  );
}
