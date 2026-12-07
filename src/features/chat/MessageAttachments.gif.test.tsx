import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MessageAttachments } from './MessageAttachments';

afterEach(() => vi.unstubAllGlobals());

const gifAttachment = {
  key: 'g',
  kind: 'gif' as const,
  name: 'Gato bailando',
  contentType: 'video/mp4',
  sizeBytes: 123456,
  url: 'https://media2.giphy.com/media/abc/giphy.mp4',
  stillUrl: 'https://media2.giphy.com/media/abc/giphy_s.gif',
  width: 800,
  height: 400,
};

describe('MessageAttachments con un GIF', () => {
  it('lo muestra en loop, mudo y sin controles ni descarga', () => {
    const { container } = render(<MessageAttachments attachments={[gifAttachment]} />);

    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('src', gifAttachment.url);
    expect(video).toHaveAttribute('poster', gifAttachment.stillUrl);
    expect(video).toHaveAttribute('loop');
    expect(video.muted).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video).not.toHaveAttribute('controls');
    expect(screen.queryByRole('link', { name: /Descargar/ })).not.toBeInTheDocument();
    expect(screen.queryByText('121 KB')).not.toBeInTheDocument();
    expect(screen.getByText('GIF')).toBeInTheDocument();
  });

  it('reserva el tamaño escalado (máx. 400×300) para que el chat no salte', () => {
    const { container } = render(<MessageAttachments attachments={[gifAttachment]} />);

    const box = container.querySelector<HTMLElement>('[data-gif]')!;
    // 800×400 → escala 0,5 por el ancho máximo de 400.
    expect(box.style.width).toBe('400px');
    expect(box.style.height).toBe('200px');
  });

  it('se ve igual mientras se envía (el archivo ya está en GIPHY)', () => {
    const { container } = render(<MessageAttachments attachments={[gifAttachment]} pending />);

    expect(container.querySelector('video')).toHaveAttribute('src', gifAttachment.url);
  });

  it('con "reducir movimiento" no arranca solo', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { container } = render(<MessageAttachments attachments={[gifAttachment]} />);

    const video = container.querySelector('video')!;
    expect(video.autoplay).toBe(false);
    expect(video).toHaveAttribute('preload', 'none');
  });
});
