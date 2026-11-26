import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { VolumeIcon } from '../../components/voice/VoiceIcons';
import { cx } from '../../ui/cx';
import { canSetMediaVolume, DEFAULT_VOLUME } from '../../voice/voiceVolume';

interface VolumeControlProps {
  /** Nombre de la persona (o del bot), para los textos accesibles. */
  name: string;
  /** Volumen actual de 0 a 1. */
  volume: number;
  onChange: (volume: number) => void;
  /** Estilo del boton: chico en la lista del sidebar, sobre video en la tarjeta de la sala. */
  variant?: 'list' | 'tile';
  className?: string;
}

const POPOVER_WIDTH = 224;
const GAP = 6;

/**
 * Boton que abre un deslizador para elegir cuanto oigo a esta persona (0% a 100%).
 *
 * El panel se monta en un portal con posicion fija: las tarjetas de la sala tienen
 * overflow-hidden y el sidebar hace scroll, asi que dentro de ellos quedaria recortado.
 * Se cierra con Escape, con un click afuera o con el mismo boton.
 */
export function VolumeControl({
  name,
  volume,
  onChange,
  variant = 'list',
  className,
}: VolumeControlProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const percent = Math.round(volume * 100);
  const changed = volume !== DEFAULT_VOLUME;
  // En iPhone/iPad el navegador no deja bajar un <audio>: se explica en vez de un slider que no hace nada.
  const adjustable = canSetMediaVolume();

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const bounds = button.getBoundingClientRect();
    const panelHeight = panelRef.current?.offsetHeight ?? 96;
    const maxLeft = window.innerWidth - POPOVER_WIDTH - 8;
    const left = Math.max(8, Math.min(bounds.right - POPOVER_WIDTH, maxLeft));
    // Abajo del boton si entra; si no, arriba (las tarjetas de abajo de la sala).
    const below = bounds.bottom + GAP;
    const top =
      below + panelHeight > window.innerHeight - 8
        ? Math.max(8, bounds.top - GAP - panelHeight)
        : below;
    setPosition({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    inputRef.current?.focus();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  return (
    <>
      <button
        aria-controls={open ? `${id}-panel` : undefined}
        aria-expanded={open}
        aria-label={`Volumen de ${name}: ${percent}%`}
        className={cx(
          'grid place-items-center rounded transition-opacity focus-visible:outline-2 focus-visible:outline-primary-300',
          variant === 'tile'
            ? 'h-8 w-8 rounded-lg bg-black/40 text-white/80 backdrop-blur-sm hover:bg-black/60 hover:text-white'
            : cx(
                'h-5 w-5',
                changed || open
                  ? 'text-primary-300'
                  : 'text-fg-subtle opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
              ),
          className,
        )}
        onClick={() => setOpen((current) => !current)}
        ref={buttonRef}
        title="Volumen solo para ti"
        type="button"
      >
        <VolumeIcon size={variant === 'tile' ? 16 : 13} />
      </button>
      {open &&
        createPortal(
          <div
            aria-label={`Volumen de ${name}`}
            className="fixed z-50 animate-card-in rounded-2xl border border-white/10 bg-surface-raised p-3 shadow-2xl"
            id={`${id}-panel`}
            onMouseDown={(event) => event.stopPropagation()}
            ref={panelRef}
            role="dialog"
            style={{
              width: `${POPOVER_WIDTH}px`,
              top: position?.top ?? -9999,
              left: position?.left ?? -9999,
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <label className="min-w-0 truncate font-bold text-fg" htmlFor={`${id}-range`}>
                Volumen de {name}
              </label>
              <output className="shrink-0 tabular-nums text-fg-muted" htmlFor={`${id}-range`}>
                {percent}%
              </output>
            </div>
            {!adjustable ? (
              <p className="text-[11px] text-fg-muted">
                En iPhone y iPad el navegador no permite cambiar el volumen de cada persona. Usá los
                botones de volumen del dispositivo o silenciala solo para ti.
              </p>
            ) : (
              <>
                <input
                  aria-valuetext={`${percent}%`}
                  className="w-full accent-primary-500"
                  id={`${id}-range`}
                  max={100}
                  min={0}
                  onChange={(event) => onChange(Number(event.target.value) / 100)}
                  ref={inputRef}
                  step={1}
                  type="range"
                  value={percent}
                />
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
                  <span>Solo lo cambia para ti</span>
                  <button
                    className="rounded px-1.5 py-0.5 font-semibold text-primary-300 hover:bg-white/5 disabled:opacity-40"
                    disabled={!changed}
                    onClick={() => onChange(DEFAULT_VOLUME)}
                    type="button"
                  >
                    Restablecer
                  </button>
                </div>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
