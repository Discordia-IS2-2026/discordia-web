import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cropImage } from './cropImage';

interface FakeCanvas {
  width: number;
  height: number;
  drawn: unknown[][];
  filled: string | null;
  types: string[];
}

let canvases: FakeCanvas[];
let webpSupported: boolean;
const originalCreateElement = document.createElement.bind(document);
const OriginalImage = globalThis.Image;

beforeEach(() => {
  canvases = [];
  webpSupported = true;
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return originalCreateElement(tag);
    const canvas: FakeCanvas & Record<string, unknown> = {
      width: 0,
      height: 0,
      drawn: [],
      filled: null,
      types: [],
      getContext: () => ({
        set fillStyle(value: string) {
          canvas.filled = value;
        },
        fillRect: () => undefined,
        drawImage: (...args: unknown[]) => canvas.drawn.push(args),
        imageSmoothingQuality: 'low',
      }),
      toBlob: (done: (blob: Blob | null) => void, type: string) => {
        canvas.types.push(type);
        // Sin soporte de WebP el navegador devuelve PNG (lo que pide la especificación).
        const actual = type === 'image/webp' && !webpSupported ? 'image/png' : type;
        done(new Blob(['pixels'], { type: actual }));
      },
    };
    canvases.push(canvas);
    return canvas as unknown as HTMLElement;
  });
  // Image que "carga" en cuanto recibe el src.
  globalThis.Image = class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      queueMicrotask(() => (value === 'blob:broken' ? this.onerror?.() : this.onload?.()));
    }
  } as unknown as typeof Image;
});

afterEach(() => {
  vi.restoreAllMocks();
  globalThis.Image = OriginalImage;
});

describe('cropImage', () => {
  it('draws the cropped area scaled down to the limit, as WebP', async () => {
    const area = { x: 100, y: 50, width: 2048, height: 2048 };
    const file = await cropImage('blob:photo', area, {
      maxWidth: 512,
      maxHeight: 512,
      name: 'server-icon',
    });

    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe('image/webp');
    expect(file.name).toBe('server-icon.webp');
    expect(canvases).toHaveLength(1);
    expect([canvases[0]!.width, canvases[0]!.height]).toEqual([512, 512]);
    expect(canvases[0]!.drawn[0]!.slice(1)).toEqual([100, 50, 2048, 2048, 0, 0, 512, 512]);
  });

  it('keeps 16:9 inside 1600×900 and never upscales a small crop', async () => {
    await cropImage(
      'blob:photo',
      { x: 0, y: 0, width: 3200, height: 1800 },
      { maxWidth: 1600, maxHeight: 900, name: 'server-banner' },
    );
    await cropImage(
      'blob:photo',
      { x: 0, y: 0, width: 640, height: 360 },
      { maxWidth: 1600, maxHeight: 900, name: 'server-banner' },
    );
    expect(canvases.map(({ width, height }) => [width, height])).toEqual([
      [1600, 900],
      [640, 360],
    ]);
  });

  it('falls back to JPEG over the app surface color when canvas cannot make WebP', async () => {
    document.documentElement.style.setProperty('--color-surface', '#17181f');
    webpSupported = false;
    const file = await cropImage(
      'blob:photo',
      { x: 0, y: 0, width: 100, height: 100 },
      { maxWidth: 512, maxHeight: 512, name: 'server-icon' },
    );

    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('server-icon.jpg');
    expect(canvases[1]!.filled).toBe('#17181f');
    expect(canvases[1]!.types).toEqual(['image/jpeg']);
  });

  it('rejects an image that cannot be read', async () => {
    await expect(
      cropImage(
        'blob:broken',
        { x: 0, y: 0, width: 10, height: 10 },
        { maxWidth: 512, maxHeight: 512, name: 'server-icon' },
      ),
    ).rejects.toThrow('No se pudo leer la imagen.');
  });
});
