/** Recorte en píxeles de la imagen original, como lo da react-easy-crop (croppedAreaPixels). */
export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropOutput {
  /** Tope de la imagen final: se achica a esto, nunca se agranda. */
  maxWidth: number;
  maxHeight: number;
  /** Nombre base del archivo, sin extensión. */
  name: string;
}

/** Calidad de WebP y JPEG: alta, el ícono y el banner se ven grandes. */
const QUALITY = 0.92;

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    image.src = src;
  });

const toBlob = (canvas: HTMLCanvasElement, type: string): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));

/**
 * Recorta `area` de la imagen y la reduce para que entre en maxWidth×maxHeight. Sale
 * en WebP; si el navegador no lo genera desde canvas (lo devuelve como PNG o null),
 * en JPEG sobre fondo oscuro, porque JPEG no tiene transparencia.
 */
export async function cropImage(src: string, area: CropArea, output: CropOutput): Promise<File> {
  const image = await loadImage(src);
  const scale = Math.min(1, output.maxWidth / area.width, output.maxHeight / area.height);
  const width = Math.max(1, Math.round(area.width * scale));
  const height = Math.max(1, Math.round(area.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('El navegador no permite procesar imágenes.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, width, height);

  const webp = await toBlob(canvas, 'image/webp');
  if (webp?.type === 'image/webp') {
    return new File([webp], `${output.name}.webp`, { type: 'image/webp' });
  }

  const flat = document.createElement('canvas');
  flat.width = width;
  flat.height = height;
  const flatContext = flat.getContext('2d');
  if (!flatContext) throw new Error('El navegador no permite procesar imágenes.');
  // Fondo de las imágenes sin transparencia (JPEG): la superficie de la app.
  flatContext.fillStyle =
    getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim() ||
    'black';
  flatContext.fillRect(0, 0, width, height);
  flatContext.drawImage(canvas, 0, 0);
  const jpeg = await toBlob(flat, 'image/jpeg');
  if (!jpeg) throw new Error('El navegador no permite procesar imágenes.');
  return new File([jpeg], `${output.name}.jpg`, { type: 'image/jpeg' });
}
