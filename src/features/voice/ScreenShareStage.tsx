import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';

import { useVoice } from '../../voice/useVoice';
import type { ScreenShare } from '../../voice/VoiceContext';
import { CompressIcon, ExpandIcon } from '../../components/voice/VoiceIcons';
import { cx } from '../../ui/cx';
import { useFullscreen } from './useFullscreen';

/**
 * Pantallas compartidas del canal de voz activo (CA1), en un panel flotante para no tapar el
 * chat: la llamada sigue mientras se navega, y el panel tambien. Desaparece cuando nadie
 * comparte (CA2) o cuando cierro las que se comparten; se reabren con el "EN VIVO" de la
 * lista de participantes. Si comparten varios, se elige a quien mirar; por defecto, a otro
 * antes que a mi propia vista previa.
 *
 * Se mueve arrastrando la barra de arriba (o con las flechas sobre la manija), para que cada
 * uno lo deje donde no le tape nada.
 */

const stageAction =
  'grid h-7 w-7 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300';

export function ScreenShareStage() {
  const { screenShares, closedScreenShares, screenFocus, closeScreenShare, isRoomOpen } =
    useVoice();
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(videoBoxRef);
  const fullscreenLabel = fullscreen.isFullscreen
    ? 'Salir de pantalla completa'
    : 'Pantalla completa';

  // Pedir mirar una pantalla (desde la lista) la pone al frente y despliega el panel.
  useEffect(() => {
    if (!screenFocus) return;
    setSelected(screenFocus.identity);
    setCollapsed(false);
  }, [screenFocus]);

  const visible = screenShares.filter((share) => !closedScreenShares[share.identity]);
  const current =
    visible.find((share) => share.identity === selected) ??
    visible.find((share) => !share.isLocal) ??
    visible[0];
  // Cambia el tamaño del panel: hay que volver a encajarlo en la ventana.
  const layoutKey = `${current?.identity ?? ''}|${visible.length}|${collapsed}`;
  const drag = useDraggablePanel(panelRef, layoutKey);

  if (isRoomOpen) return null;
  if (!current) return null;
  const title = current.isLocal ? 'Estás compartiendo tu pantalla' : `Pantalla de ${current.name}`;

  return (
    <section
      aria-label="Pantalla compartida"
      className={cx(
        'fixed top-16 right-4 z-40 flex w-[min(560px,calc(100vw-32px))] animate-card-in flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-sunken text-fg shadow-2xl',
        drag.dragging && 'shadow-black/60',
      )}
      data-dragging={drag.dragging || undefined}
      ref={panelRef}
      style={drag.style}
    >
      <header
        className={cx(
          'flex items-center gap-2 border-b border-white/5 px-2 py-1.5',
          drag.dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
        {...drag.handleProps}
      >
        <button
          aria-label="Mover panel"
          className="grid h-7 w-5 place-items-center rounded text-fg-subtle focus-visible:outline-2 focus-visible:outline-primary-300"
          onDoubleClick={drag.reset}
          onKeyDown={drag.onGripKeyDown}
          title="Arrastrá para mover · flechas del teclado · doble clic para volver a la esquina"
          type="button"
        >
          <span aria-hidden="true">⠿</span>
        </button>
        <span className="rounded bg-danger-500 px-1.5 text-[9px] font-black">EN VIVO</span>
        <strong className="min-w-0 flex-1 truncate text-sm">{title}</strong>
        <div className="flex gap-1" data-stage-actions="">
          {!collapsed && !fullscreen.isFullscreen && (
            <button
              aria-label={fullscreenLabel}
              className={stageAction}
              onClick={fullscreen.toggle}
              title={fullscreenLabel}
              type="button"
            >
              {fullscreen.isFullscreen ? <CompressIcon /> : <ExpandIcon />}
            </button>
          )}
          <button
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Mostrar pantalla compartida' : 'Minimizar pantalla compartida'}
            className={stageAction}
            onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? 'Mostrar' : 'Minimizar'}
            type="button"
          >
            <span aria-hidden="true">{collapsed ? '▴' : '▾'}</span>
          </button>
          <button
            aria-label={
              current.isLocal ? 'Cerrar mi vista previa' : `Cerrar pantalla de ${current.name}`
            }
            className={stageAction}
            onClick={() => closeScreenShare(current.identity)}
            title="Cerrar (se vuelve a abrir desde EN VIVO en la lista del canal)"
            type="button"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      </header>

      {!collapsed && (
        <>
          {visible.length > 1 && (
            <div
              aria-label="Elegir pantalla"
              className="flex gap-1 border-b border-white/5 p-1.5"
              role="group"
            >
              {visible.map((share) => (
                <button
                  aria-pressed={share.identity === current.identity}
                  className="rounded-lg px-2.5 py-1 text-xs text-fg-muted aria-pressed:bg-primary-500/15 aria-pressed:text-primary-200"
                  key={share.identity}
                  onClick={() => setSelected(share.identity)}
                  type="button"
                >
                  {share.isLocal ? 'Tu pantalla' : share.name}
                </button>
              ))}
            </div>
          )}
          <div className="relative bg-black" ref={videoBoxRef}>
            <ScreenShareVideo label={title} share={current} />
            {fullscreen.isFullscreen && (
              <button
                aria-label="Salir de pantalla completa"
                className="absolute top-3 right-3 z-10 grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-surface-sunken/85 text-fg-muted shadow-lg backdrop-blur transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
                onClick={fullscreen.toggle}
                title="Salir de pantalla completa"
                type="button"
              >
                <CompressIcon />
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

interface Position {
  x: number;
  y: number;
}

// Posicion elegida por este usuario en este navegador. Es solo una comodidad: si no se puede
// leer o guardar (modo privado, almacenamiento bloqueado) el panel vuelve a su esquina.
const POSITION_KEY = 'discordia:screen-share-position';
const EDGE = 8; // margen minimo con el borde de la ventana
const KEY_STEP = 24;

function loadPosition(): Position | null {
  try {
    const raw = window.localStorage.getItem(POSITION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Position>;
    return typeof value.x === 'number' &&
      Number.isFinite(value.x) &&
      typeof value.y === 'number' &&
      Number.isFinite(value.y)
      ? { x: value.x, y: value.y }
      : null;
  } catch {
    return null;
  }
}

function savePosition(position: Position | null) {
  try {
    if (position) window.localStorage.setItem(POSITION_KEY, JSON.stringify(position));
    else window.localStorage.removeItem(POSITION_KEY);
  } catch {
    /* sin almacenamiento: solo no se recuerda */
  }
}

/** Mantiene el panel entero dentro de la ventana (nunca queda inalcanzable). */
function clampToViewport(position: Position, panel: HTMLElement | null): Position {
  const maxX = Math.max(EDGE, window.innerWidth - (panel?.offsetWidth ?? 0) - EDGE);
  const maxY = Math.max(EDGE, window.innerHeight - (panel?.offsetHeight ?? 0) - EDGE);
  return {
    x: Math.min(Math.max(EDGE, position.x), maxX),
    y: Math.min(Math.max(EDGE, position.y), maxY),
  };
}

/**
 * Arrastre del panel con pointer events (mouse, touch y lapiz). Sin posicion guardada el
 * panel queda en su esquina por CSS; al moverlo pasa a `left/top` fijos.
 */
function useDraggablePanel(panelRef: RefObject<HTMLElement | null>, layoutKey: string) {
  const [position, setPosition] = useState<Position | null>(loadPosition);
  const [dragging, setDragging] = useState(false);
  // Distancia del puntero a la esquina del panel al empezar, para que no "salte".
  const grabRef = useRef<{ pointerId: number; dx: number; dy: number } | null>(null);

  // Al cambiar el tamaño (minimizar, otra pantalla) o la ventana, volver a encajarlo.
  useLayoutEffect(() => {
    const fit = () =>
      setPosition((current) => {
        if (!current) return current;
        const next = clampToViewport(current, panelRef.current);
        return next.x === current.x && next.y === current.y ? current : next;
      });
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [layoutKey, panelRef]);

  // Se guarda al soltar, no en cada movimiento.
  useEffect(() => {
    if (!dragging) savePosition(position);
  }, [position, dragging]);

  const moveTo = (next: Position) => setPosition(clampToViewport(next, panelRef.current));

  const handleProps = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // Los botones de la barra (minimizar, cerrar...) no arrastran; la manija si.
      const target = event.target as HTMLElement;
      if (event.button !== 0 || target.closest('[data-stage-actions]')) return;
      const panel = panelRef.current;
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      grabRef.current = {
        pointerId: event.pointerId,
        dx: event.clientX - rect.left,
        dy: event.clientY - rect.top,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.preventDefault(); // que no seleccione texto mientras arrastra
      setDragging(true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const grab = grabRef.current;
      if (!grab || grab.pointerId !== event.pointerId) return;
      moveTo({ x: event.clientX - grab.dx, y: event.clientY - grab.dy });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (grabRef.current?.pointerId !== event.pointerId) return;
      grabRef.current = null;
      setDragging(false);
    },
    onPointerCancel: () => {
      grabRef.current = null;
      setDragging(false);
    },
  };

  const onGripKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    if (event.key === 'Home') {
      event.preventDefault();
      setPosition(null);
      return;
    }
    const step = steps[event.key];
    const panel = panelRef.current;
    if (!step || !panel) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    const from = position ?? { x: rect.left, y: rect.top };
    moveTo({ x: from.x + step[0], y: from.y + step[1] });
  };

  return {
    dragging,
    handleProps,
    onGripKeyDown,
    reset: () => setPosition(null),
    style: position ? { left: position.x, top: position.y, right: 'auto' } : undefined,
  };
}

/** <video> de una pantalla. LiveKit le enchufa la pista y la saca al desmontar o cambiar. */
function ScreenShareVideo({ share, label }: { share: ScreenShare; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    share.track.attach(element);
    return () => {
      share.track.detach(element);
    };
  }, [share.track]);

  // `muted`: el sonido de la pantalla (si lo hay) llega por su propia pista de audio.
  return (
    <video
      aria-label={label}
      autoPlay
      className="block aspect-video w-full object-contain"
      muted
      playsInline
      ref={videoRef}
    />
  );
}
