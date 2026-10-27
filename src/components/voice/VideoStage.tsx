import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';

import { useVoice } from '../../voice/useVoice';
import type { ScreenShare } from '../../voice/VoiceContext';
import { ExpandIcon } from './VoiceIcons';

/** Un video del canal: una pantalla compartida o una camara encendida. */
interface VideoItem {
  /** `screen:<userId>` o `camera:<userId>`: una persona puede tener las dos a la vez. */
  key: string;
  kind: 'screen' | 'camera';
  identity: string;
  name: string;
  track: ScreenShare['track'];
  isLocal: boolean;
}

/**
 * Pantallas compartidas y camaras del canal de voz activo (CA1), en un panel flotante para no
 * tapar el chat: la llamada sigue mientras se navega, y el panel tambien. Desaparece cuando
 * nadie comparte ni tiene la camara encendida (CA2) o cuando cierro todo lo que se ve; se
 * reabren con el "EN VIVO" de la lista de participantes. Si hay varios, se elige a quien mirar;
 * por defecto, a otro antes que a mi propia vista previa.
 *
 * Se mueve arrastrando la barra de arriba (o con las flechas sobre la manija), para que cada
 * uno lo deje donde no le tape nada.
 */
export function VideoStage() {
  const { screenShares, closedScreenShares, screenFocus, closeScreenShare, cameraShares } =
    useVoice();
  const [selected, setSelected] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);

  // Pedir mirar una pantalla (desde la lista) la pone al frente y despliega el panel.
  useEffect(() => {
    if (!screenFocus) return;
    setSelected(`screen:${screenFocus.identity}`);
    setCollapsed(false);
  }, [screenFocus]);

  const visible: VideoItem[] = [
    ...screenShares
      .filter((share) => !closedScreenShares[share.identity])
      .map((share) => ({
        key: `screen:${share.identity}`,
        kind: 'screen' as const,
        identity: share.identity,
        name: share.name,
        track: share.track,
        isLocal: share.isLocal,
      })),
    ...cameraShares.map((camera) => ({
      key: `camera:${camera.identity}`,
      kind: 'camera' as const,
      identity: camera.identity,
      name: camera.name,
      track: camera.track,
      isLocal: camera.isLocal,
    })),
  ];
  const current =
    visible.find((item) => item.key === selected) ??
    visible.find((item) => !item.isLocal) ??
    visible[0];
  // Cambia el tamaño del panel: hay que volver a encajarlo en la ventana.
  const layoutKey = `${current?.key ?? ''}|${visible.length}|${collapsed}`;
  const drag = useDraggablePanel(panelRef, layoutKey);

  if (!current) return null;
  const title =
    current.kind === 'screen'
      ? current.isLocal
        ? 'Estás compartiendo tu pantalla'
        : `Pantalla de ${current.name}`
      : current.isLocal
        ? 'Tu cámara'
        : `Cámara de ${current.name}`;

  return (
    <section
      aria-label="Video en vivo"
      className={`screen-share-stage${drag.dragging ? ' dragging' : ''}`}
      ref={panelRef}
      style={drag.style}
    >
      <header className="screen-share-header" {...drag.handleProps}>
        <button
          aria-label="Mover panel"
          className="screen-share-grip"
          onDoubleClick={drag.reset}
          onKeyDown={drag.onGripKeyDown}
          title="Arrastrá para mover · flechas del teclado · doble clic para volver a la esquina"
          type="button"
        >
          <span aria-hidden="true">⠿</span>
        </button>
        <span className="voice-participant-live">EN VIVO</span>
        <strong className="screen-share-title">{title}</strong>
        <div className="screen-share-actions">
          {!collapsed && (
            <button
              aria-label="Pantalla completa"
              className="screen-share-action"
              onClick={() => void videoBoxRef.current?.requestFullscreen?.().catch(() => undefined)}
              title="Pantalla completa"
              type="button"
            >
              <ExpandIcon />
            </button>
          )}
          <button
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Mostrar pantalla compartida' : 'Minimizar pantalla compartida'}
            className="screen-share-action"
            onClick={() => setCollapsed((value) => !value)}
            title={collapsed ? 'Mostrar' : 'Minimizar'}
            type="button"
          >
            <span aria-hidden="true">{collapsed ? '▴' : '▾'}</span>
          </button>
          {current.kind === 'screen' && (
            <button
              aria-label={
                current.isLocal ? 'Cerrar mi vista previa' : `Cerrar pantalla de ${current.name}`
              }
              className="screen-share-action"
              onClick={() => closeScreenShare(current.identity)}
              title="Cerrar (se vuelve a abrir desde EN VIVO en la lista del canal)"
              type="button"
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
      </header>

      {!collapsed && (
        <>
          {visible.length > 1 && (
            <div aria-label="Elegir pantalla" className="screen-share-tabs" role="group">
              {visible.map((item) => (
                <button
                  aria-pressed={item.key === current.key}
                  className="screen-share-tab"
                  key={item.key}
                  onClick={() => setSelected(item.key)}
                  type="button"
                >
                  {tabLabel(item)}
                </button>
              ))}
            </div>
          )}
          <div className="screen-share-video-box" ref={videoBoxRef}>
            <VideoElement label={title} item={current} />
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
      if (event.button !== 0 || target.closest('.screen-share-actions')) return;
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

function tabLabel(item: VideoItem) {
  if (item.kind === 'screen') return item.isLocal ? 'Tu pantalla' : item.name;
  return item.isLocal ? 'Tu cámara' : `Cámara · ${item.name}`;
}

/**
 * <video> de una pantalla o camara. LiveKit le enchufa la pista y la saca al desmontar o cambiar.
 * Mi propia camara se espeja, como en un espejo; las pantallas nunca.
 */
function VideoElement({ item, label }: { item: VideoItem; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    item.track.attach(element);
    return () => {
      item.track.detach(element);
    };
  }, [item.track]);

  // `muted`: el sonido de la pantalla (si lo hay) llega por su propia pista de audio.
  const mirrored = item.kind === 'camera' && item.isLocal;
  return (
    <video
      aria-label={label}
      autoPlay
      className={`screen-share-video${mirrored ? ' mirrored' : ''}`}
      muted
      playsInline
      ref={videoRef}
    />
  );
}
