import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MessageAttachments } from './MessageAttachments';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const base = 'http://storage/discordia-media/attachment';

describe('MessageAttachments', () => {
  it('muestra imágenes en línea, videos con reproductor y PDF con descarga', () => {
    const { container } = render(
      <MessageAttachments
        attachments={[
          {
            key: '1',
            name: 'foto.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            url: `${base}/1.png`,
          },
          {
            key: '2',
            name: 'clip.mp4',
            contentType: 'video/mp4',
            sizeBytes: 3 * 1024 * 1024,
            url: `${base}/2.mp4`,
          },
          {
            key: '3',
            name: 'apunte.pdf',
            contentType: 'application/pdf',
            sizeBytes: 4096,
            url: `${base}/3.pdf`,
          },
        ]}
      />,
    );

    expect(screen.getByRole('img', { name: 'foto.png' })).toHaveAttribute('src', `${base}/1.png`);
    const video = container.querySelector('video');
    expect(video).toHaveAttribute('src', `${base}/2.mp4`);
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(screen.getByRole('link', { name: 'Descargar apunte.pdf' })).toHaveAttribute(
      'href',
      `${base}/3.pdf`,
    );
    expect(screen.getByText('4 KB')).toBeInTheDocument();
  });

  it('al tocar una imagen se abre en grande en la misma pantalla, con el autor', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(
      <MessageAttachments
        attachments={[
          {
            key: '1',
            name: 'foto.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            url: `${base}/1.png`,
          },
        ]}
        sender={{ id: 'u1', name: 'Ana', avatarUrl: null, sentAt: '2026-11-22T15:35:00.000Z' }}
      />,
    );

    expect(screen.queryByRole('link', { name: /foto\.png/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver foto.png' }));

    const viewer = screen.getByRole('dialog', { name: 'foto.png' });
    expect(within(viewer).getByRole('img', { name: 'foto.png' })).toHaveAttribute(
      'src',
      `${base}/1.png`,
    );
    // Mínimo: quién lo mandó, Descargar y Cerrar (sin nombre ni tamaño del archivo).
    expect(within(viewer).getByText('Ana')).toBeInTheDocument();
    expect(within(viewer).getByRole('link', { name: 'Descargar foto.png' })).toBeInTheDocument();
    expect(within(viewer).queryByText('2 KB')).not.toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();

    await userEvent.click(within(viewer).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('un clic fuera de la imagen cierra el visor; sobre la imagen, no', async () => {
    render(
      <MessageAttachments
        attachments={[
          {
            key: '1',
            name: 'foto.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            url: `${base}/1.png`,
          },
        ]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Ver foto.png' }));
    const viewer = screen.getByRole('dialog');
    await userEvent.click(within(viewer).getByRole('img', { name: 'foto.png' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await userEvent.click(within(viewer).getByRole('img', { name: 'foto.png' }).parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Esc cierra el visor', async () => {
    render(
      <MessageAttachments
        attachments={[
          {
            key: '1',
            name: 'foto.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            url: `${base}/1.png`,
          },
        ]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Ver foto.png' }));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('el video también se puede descargar, con su nombre original', async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(['video'])));
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => 'blob:clip');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(
      <MessageAttachments
        attachments={[
          {
            key: '1',
            name: 'clip.mp4',
            contentType: 'video/mp4',
            sizeBytes: 3 * 1024 * 1024,
            url: `${base}/2.mp4`,
          },
        ]}
      />,
    );

    expect(screen.getByText('clip.mp4')).toBeInTheDocument();
    expect(screen.getByText('3 MB')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Descargar clip.mp4' }));

    expect(fetchMock).toHaveBeenCalledWith(`${base}/2.mp4`);
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('clip.mp4');
    expect(anchor.href).toBe('blob:clip');
  });

  it('si la descarga falla, abre el archivo en otra pestaña', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(
      <MessageAttachments
        attachments={[
          {
            key: '3',
            name: 'apunte.pdf',
            contentType: 'application/pdf',
            sizeBytes: 4096,
            url: `${base}/3.pdf`,
          },
        ]}
      />,
    );

    await userEvent.click(screen.getByRole('link', { name: 'Descargar apunte.pdf' }));

    await vi.waitFor(() =>
      expect(open).toHaveBeenCalledWith(`${base}/3.pdf`, '_blank', 'noopener,noreferrer'),
    );
  });

  it('un video pendiente de envío se muestra como tarjeta, sin reproductor', () => {
    const { container } = render(
      <MessageAttachments
        attachments={[
          { key: '1', name: 'clip.mov', contentType: 'video/quicktime', sizeBytes: 1024 },
        ]}
        pending
      />,
    );

    expect(container.querySelector('video')).toBeNull();
    expect(screen.getByText('clip.mov')).toBeInTheDocument();
  });
});
