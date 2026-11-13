import { useEffect, useId, useRef, useState } from 'react';
import Cropper from 'react-easy-crop';
import type { Area, Point } from 'react-easy-crop';
import 'react-easy-crop/react-easy-crop.css';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface ImageCropDialogProps {
  /** URL de la imagen elegida (object URL del archivo). */
  imageSrc: string;
  /** Ancho / alto del recorte: 1 para el ícono, 16 / 9 para el banner. */
  aspect: number;
  /** round: vista previa redondeada, como el ícono en el rail. */
  shape: 'round' | 'rect';
  title: string;
  description?: string;
  /** Recorte elegido, en píxeles de la imagen original. */
  onApply: (area: Area) => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Recortador de imágenes como en Discord: se arrastra la imagen y se hace zoom con
 * el control deslizante, la rueda del mouse o las flechas (sobre la imagen). Recién
 * "Aplicar" entrega el recorte; "Cancelar" o Escape no cambian nada.
 */
export function ImageCropDialog({
  imageSrc,
  aspect,
  shape,
  title,
  description,
  onApply,
  onCancel,
}: ImageCropDialogProps) {
  const ids = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const zoomRef = useRef<HTMLInputElement>(null);
  // Capturar el foco anterior antes de que autoFocus lo mueva al diálogo.
  const previousFocusRef = useRef(document.activeElement);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [area, setArea] = useState<Area | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = previousFocusRef.current;
    dialog?.showModal();
    zoomRef.current?.focus();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const cancel = () => {
    if (!isApplying) onCancel();
  };

  const apply = async () => {
    if (!area || isApplying) return;
    setIsApplying(true);
    try {
      await onApply(area);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <dialog
      aria-describedby={description ? `${ids}-description` : undefined}
      aria-labelledby={`${ids}-title`}
      className={`modal image-crop-dialog image-crop-dialog-${shape}`}
      onCancel={(event) => {
        // Escape cierra solo el recortador, no el modal de ajustes que está debajo.
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
      ref={dialogRef}
    >
      <h2 id={`${ids}-title`}>{title}</h2>
      {description && <p id={`${ids}-description`}>{description}</p>}
      <div className="image-crop-area">
        <Cropper
          aspect={aspect}
          crop={crop}
          cropShape={shape}
          disableAutomaticStylesInjection
          image={imageSrc}
          maxZoom={MAX_ZOOM}
          mediaProps={{ alt: 'Imagen a recortar' }}
          minZoom={MIN_ZOOM}
          onCropChange={setCrop}
          onCropComplete={(_percentages, pixels) => setArea(pixels)}
          onZoomChange={setZoom}
          showGrid={shape === 'rect'}
          zoom={zoom}
          zoomWithScroll
          cropperProps={{ 'aria-label': 'Área de recorte: arrastrá la imagen o usá las flechas' }}
        />
      </div>
      <label className="image-crop-zoom" htmlFor={`${ids}-zoom`}>
        <span>Zoom</span>
        <input
          aria-valuetext={`${Math.round(zoom * 100)}%`}
          autoFocus
          disabled={isApplying}
          id={`${ids}-zoom`}
          max={MAX_ZOOM}
          min={MIN_ZOOM}
          onChange={(event) => setZoom(Number(event.target.value))}
          ref={zoomRef}
          step={0.01}
          type="range"
          value={zoom}
        />
      </label>
      <div className="modal-actions">
        <button className="secondary-button" disabled={isApplying} onClick={cancel} type="button">
          Cancelar
        </button>
        <button
          className="primary-button"
          disabled={!area || isApplying}
          onClick={() => void apply()}
          type="button"
        >
          {isApplying ? 'Aplicando…' : 'Aplicar'}
        </button>
      </div>
    </dialog>
  );
}
