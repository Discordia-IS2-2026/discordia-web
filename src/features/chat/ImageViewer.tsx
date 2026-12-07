import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';

import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { DownloadLink } from './AttachmentDownload';
import { formatTime } from './messageFormat';

/** Quién mandó el mensaje: el visor lo muestra arriba a la izquierda. */
export interface AttachmentSender {
  id: string;
  name: string;
  avatarUrl?: string | null;
  sentAt: string;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
/** Cuánto acerca cada paso de la rueda o de `+`. */
const STEP = 1.25;
/** Un clic en la imagen (o la lupa) acerca a este zoom. */
const CLICK_SCALE = 2;
/** Más movimiento que esto es arrastrar, no un clic. */
const DRAG_THRESHOLD = 3;

interface View {
  scale: number;
  x: number;
  y: number;
}

const RESET: View = { scale: 1, x: 0, y: 0 };

/** Punto del cursor relativo al centro del escenario (el origen del zoom). */
const pointFrom = (stage: HTMLElement | null, clientX: number, clientY: number) => {
  if (!stage) return { px: 0, py: 0 };
  const rect = stage.getBoundingClientRect();
  return { px: clientX - (rect.left + rect.width / 2), py: clientY - (rect.top + rect.height / 2) };
};

const viewerButton =
  'grid h-10 w-10 place-items-center rounded-xl text-fg-secondary transition hover:bg-white/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300';

/**
 * Zoom con la rueda (hacia el cursor), clic para acercar o volver, arrastrar para
 * moverse con zoom, y `+`/`-`/`0` desde el teclado. El desplazamiento se limita
 * para que la imagen no se vaya fuera de la pantalla.
 */
function useImageZoom() {
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<View>(RESET);
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<{ id: number; x: number; y: number; from: View; moved: boolean } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);

  /** Limita el desplazamiento a lo que sobresale de la imagen agrandada. */
  const clamp = useCallback((next: View): View => {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (next.scale <= MIN_SCALE || !stage || !image) return { ...next, x: 0, y: 0 };
    const maxX = Math.max(0, (image.offsetWidth * next.scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * next.scale - stage.clientHeight) / 2);
    return {
      scale: next.scale,
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    };
  }, []);

  /** Cambia el zoom dejando quieto el punto (px, py), relativo al centro del escenario. */
  const zoomAt = useCallback(
    (nextScale: number, px = 0, py = 0) => {
      const current = viewRef.current;
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
      const ratio = scale / current.scale;
      setView(clamp({ scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio }));
    },
    [clamp],
  );

  // La rueda necesita un listener no pasivo para que no scrollee la página.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { px, py } = pointFrom(stageRef.current, event.clientX, event.clientY);
      zoomAt(viewRef.current.scale * (event.deltaY < 0 ? STEP : 1 / STEP), px, py);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const imageHandlers = {
    onPointerDown: (event: PointerEvent<HTMLImageElement>) => {
      if (event.button !== 0) return;
      drag.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        from: viewRef.current,
        moved: false,
      };
      if (viewRef.current.scale > MIN_SCALE)
        event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLImageElement>) => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId || start.from.scale <= MIN_SCALE) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      start.moved = true;
      setDragging(true);
      setView(clamp({ scale: start.from.scale, x: start.from.x + dx, y: start.from.y + dy }));
    },
    onPointerUp: () => {
      setDragging(false);
    },
    onClick: (event: MouseEvent<HTMLImageElement>) => {
      const wasDrag = drag.current?.moved;
      drag.current = null;
      if (wasDrag) return;
      if (viewRef.current.scale > MIN_SCALE) setView(RESET);
      else {
        const { px, py } = pointFrom(stageRef.current, event.clientX, event.clientY);
        zoomAt(CLICK_SCALE, px, py);
      }
    },
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === '+' || event.key === '=') zoomAt(viewRef.current.scale * STEP);
    else if (event.key === '-') zoomAt(viewRef.current.scale / STEP);
    else if (event.key === '0') setView(RESET);
    else return;
    event.preventDefault();
  };

  const toggle = () => {
    if (viewRef.current.scale > MIN_SCALE) setView(RESET);
    else zoomAt(CLICK_SCALE);
  };

  return { stageRef, imageRef, view, dragging, imageHandlers, onKeyDown, toggle };
}

/**
 * Imagen en grande sobre la misma pantalla, como el visor de Discord pero mínimo:
 * arriba a la izquierda quién la mandó; arriba a la derecha zoom, Descargar y
 * Cerrar. Esc, la X o un clic fuera de la imagen cierran.
 */
export function ImageViewer({
  url,
  name,
  sender,
  onClose,
}: {
  url: string;
  name: string;
  sender?: AttachmentSender;
  onClose: () => void;
}) {
  const zoom = useImageZoom();
  const zoomed = zoom.view.scale > MIN_SCALE;
  // Clic en el fondo (no en la imagen ni en los botones) cierra.
  const closeOnBackdrop = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) onClose();
  };
  return (
    <Modal dismissible={false} label={name} onClose={onClose} variant="lightbox">
      <div
        className="flex h-full w-full flex-col"
        onClick={closeOnBackdrop}
        onKeyDown={zoom.onKeyDown}
      >
        <header
          className="relative z-10 flex items-center gap-3 px-4 py-3"
          onClick={closeOnBackdrop}
        >
          {sender && (
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                className="rounded-full"
                id={sender.id}
                name={sender.name}
                size="sm"
                src={sender.avatarUrl}
              />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-sm font-semibold text-fg">{sender.name}</p>
                <p className="text-xs text-fg-faint">{formatTime(sender.sentAt)}</p>
              </div>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-black/40 p-1">
              <button
                aria-label={zoomed ? 'Alejar' : 'Acercar'}
                aria-pressed={zoomed}
                className={viewerButton}
                onClick={zoom.toggle}
                type="button"
              >
                <Icon name={zoomed ? 'zoomOut' : 'zoomIn'} size={20} />
              </button>
              <DownloadLink className={viewerButton} name={name} url={url} />
            </div>
            <button
              aria-label="Cerrar"
              className={cx(viewerButton, 'border border-white/10 bg-black/40')}
              data-autofocus=""
              onClick={onClose}
              type="button"
            >
              <Icon name="x" size={20} />
            </button>
          </div>
        </header>
        <div
          className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4 pb-6"
          data-testid="image-viewer-stage"
          onClick={closeOnBackdrop}
          ref={zoom.stageRef}
        >
          <img
            {...zoom.imageHandlers}
            alt={name}
            className={cx(
              'max-h-full max-w-full touch-none object-contain select-none',
              zoomed ? (zoom.dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
              !zoom.dragging && 'transition-transform duration-150 ease-out',
            )}
            draggable={false}
            ref={zoom.imageRef}
            src={url}
            style={{
              transform: `translate3d(${zoom.view.x}px, ${zoom.view.y}px, 0) scale(${zoom.view.scale})`,
            }}
          />
        </div>
      </div>
    </Modal>
  );
}
