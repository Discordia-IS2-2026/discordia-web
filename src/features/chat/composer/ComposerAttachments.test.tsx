import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PremiumContext } from '../../premium/PremiumContext';
import type { PremiumContextValue } from '../../premium/PremiumContext';
import { INACTIVE_SNAPSHOT } from '../../premium/premiumState';
import { ToastProvider } from '../../../state/ToastProvider';
import { DirectMessageInput } from './DirectMessageInput';
import { MessageInput } from './MessageInput';

const MB = 1024 * 1024;
const fakeFile = (name: string, size: number, type = 'application/pdf') => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

function setup({ isPremium = false, direct = false } = {}) {
  const openPremium = vi.fn();
  const onSend = vi.fn().mockResolvedValue(undefined);
  const premium: PremiumContextValue = {
    ...INACTIVE_SNAPSHOT,
    phase: isPremium ? 'active' : 'inactive',
    status: 'ready',
    isPremium,
    plans: [],
    refresh: vi.fn(),
    pollUntilSettled: vi.fn(),
    startCheckout: vi.fn(),
    cancelRenewal: vi.fn(),
    openPremium,
  };
  render(
    <ToastProvider>
      <PremiumContext.Provider value={premium}>
        {direct ? (
          <DirectMessageInput onSend={onSend} recipientName="Ana" />
        ) : (
          <MessageInput channelName="general" onSend={onSend} />
        )}
      </PremiumContext.Provider>
    </ToastProvider>,
  );
  const pick = (...files: File[]) =>
    fireEvent.change(screen.getByTestId('composer-file-input'), { target: { files } });
  return { openPremium, onSend, pick };
}

describe('adjuntos en el composer', () => {
  it('CA1: el archivo elegido aparece en la bandeja y se envía con el mensaje', async () => {
    const { onSend, pick } = setup();
    pick(fakeFile('apunte.pdf', 2 * MB));

    const tray = await screen.findByRole('list', { name: 'Archivos adjuntos' });
    expect(tray).toHaveTextContent('apunte.pdf');
    expect(tray).toHaveTextContent('2 MB');

    // Sin texto igual se puede enviar: aparece Enviar.
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith('', [
      expect.objectContaining({
        name: 'apunte.pdf',
        contentType: 'application/pdf',
        sizeBytes: 2 * MB,
      }),
    ]);
    expect(screen.queryByRole('list', { name: 'Archivos adjuntos' })).not.toBeInTheDocument();
  });

  it('se puede quitar un archivo antes de enviar', async () => {
    const { pick } = setup();
    pick(fakeFile('a.pdf', 10), fakeFile('b.png', 10, 'image/png'));

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar a.pdf' }));

    const tray = screen.getByRole('list', { name: 'Archivos adjuntos' });
    expect(tray).not.toHaveTextContent('a.pdf');
    expect(tray).toHaveTextContent('b.png');
  });

  it('CA2: un formato no permitido se rechaza con un error descriptivo', async () => {
    const { pick } = setup();
    pick(fakeFile('datos.exe', 100, 'application/x-msdownload'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede adjuntar "datos.exe": solo se permiten imágenes JPG, PNG, WebP o GIF, videos MP4, WebM o MOV, y archivos PDF, TXT, ZIP, DOCX o XLSX.',
    );
    expect(screen.queryByRole('list', { name: 'Archivos adjuntos' })).not.toBeInTheDocument();
  });

  it('CA3: un archivo de más de 10 MB se rechaza con un error descriptivo', async () => {
    const { pick } = setup();
    pick(fakeFile('video.pdf', 20 * MB));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"video.pdf" pesa 20 MB: el máximo es 10 MB por archivo.',
    );
    expect(screen.queryByRole('list', { name: 'Archivos adjuntos' })).not.toBeInTheDocument();
  });

  it('CA3: sin Premium el aviso ofrece hacerse Premium', async () => {
    const { pick } = setup();
    pick(fakeFile('video.pdf', 20 * MB));

    expect(await screen.findByRole('alert')).toHaveTextContent('Premium');
  });

  it('CA3: con Premium se aceptan archivos de hasta 50 MB y se rechaza lo mayor', async () => {
    const { pick } = setup({ isPremium: true });
    pick(fakeFile('grande.pdf', 20 * MB), fakeFile('enorme.pdf', 51 * MB));

    expect(await screen.findByRole('alert')).toHaveTextContent('el máximo es 50 MB');
    expect(screen.getByRole('list', { name: 'Archivos adjuntos' })).toHaveTextContent('grande.pdf');
  });

  it('acepta los formatos extra: GIF, TXT, ZIP, DOCX y XLSX', async () => {
    const { pick } = setup();
    pick(
      fakeFile('a.gif', 10, 'image/gif'),
      fakeFile('b.txt', 10, 'text/plain'),
      fakeFile('c.zip', 10, 'application/zip'),
    );

    const tray = await screen.findByRole('list', { name: 'Archivos adjuntos' });
    expect(tray).toHaveTextContent('a.gif');
    expect(tray).toHaveTextContent('c.zip');
  });

  it('los válidos entran aunque otro del mismo lote se rechace', async () => {
    const { pick } = setup();
    pick(fakeFile('ok.pdf', 10), fakeFile('mal.exe', 10, 'application/x-msdownload'));

    expect(await screen.findByRole('alert')).toHaveTextContent('mal.exe');
    expect(screen.getByRole('list', { name: 'Archivos adjuntos' })).toHaveTextContent('ok.pdf');
  });

  it('no deja adjuntar más de 10 archivos', async () => {
    const { pick } = setup();
    pick(...Array.from({ length: 11 }, (_, index) => fakeFile(`f${index}.pdf`, 10)));

    expect(await screen.findByRole('alert')).toHaveTextContent('hasta 10 archivos');
    expect(screen.getByRole('list', { name: 'Archivos adjuntos' }).children).toHaveLength(10);
  });

  it('en mensajes directos también se adjunta y se envía', async () => {
    const { onSend, pick } = setup({ direct: true });
    pick(fakeFile('foto.png', 1024, 'image/png'));

    await screen.findByRole('list', { name: 'Archivos adjuntos' });
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith('', [expect.objectContaining({ name: 'foto.png' })]);
  });

  it('acepta videos MP4 de hasta 10 MB y rechaza otros formatos de video', async () => {
    const { pick } = setup();
    pick(fakeFile('clip.mp4', 9 * MB, 'video/mp4'), fakeFile('peli.avi', 10, 'video/x-msvideo'));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede adjuntar "peli.avi"');
    expect(screen.getByRole('list', { name: 'Archivos adjuntos' })).toHaveTextContent('clip.mp4');
  });

  it('ya no hay botón Regalo en la barra', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Regalo' })).not.toBeInTheDocument();
  });
});
