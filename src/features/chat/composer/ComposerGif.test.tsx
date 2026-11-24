import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gifsApi } from '@discordia/core';
import type { Gif } from '@discordia/core';

import { DirectMessageInput } from './DirectMessageInput';
import { MessageInput } from './MessageInput';

const gif: Gif = {
  id: 'abc',
  title: 'Gato bailando',
  url: 'https://media2.giphy.com/media/abc/giphy.mp4',
  previewUrl: 'https://media2.giphy.com/media/abc/200.mp4',
  stillUrl: 'https://media2.giphy.com/media/abc/giphy_s.gif',
  gifUrl: 'https://media2.giphy.com/media/abc/200.gif',
  previewGifUrl: 'https://media2.giphy.com/media/abc/100.gif',
  width: 480,
  height: 270,
  sizeBytes: 1000,
};

beforeEach(() => {
  vi.spyOn(gifsApi, 'trending').mockResolvedValue({ results: [gif], next: null });
});
afterEach(() => vi.restoreAllMocks());

/** Abre el popup de emojis y GIFs y va a la pestaña pedida. */
const openTab = async (tab: 'Emojis' | 'Personalizados' | 'GIFs') => {
  await userEvent.click(screen.getByRole('button', { name: 'Emojis y GIFs' }));
  await userEvent.click(await screen.findByRole('tab', { name: tab }));
};

describe('pestaña GIFs del popup del composer', () => {
  it('en un MD: elegir un GIF lo manda y cierra el popup', async () => {
    const onSendGif = vi.fn().mockResolvedValue(undefined);
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={onSendGif} recipientName="Ana" />);

    await openTab('GIFs');
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(onSendGif).toHaveBeenCalledWith(gif);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Emojis y GIFs' })).not.toBeInTheDocument(),
    );
  });

  it('en un canal: lo mismo, y el texto escrito queda en el campo', async () => {
    const onSendGif = vi.fn().mockResolvedValue(undefined);
    const onSend = vi.fn();
    render(<MessageInput channelName="general" onSend={onSend} onSendGif={onSendGif} />);
    const editor = screen.getByLabelText('Mensaje para #general');
    editor.appendChild(document.createTextNode('hola'));

    await openTab('GIFs');
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(onSendGif).toHaveBeenCalledWith(gif);
    expect(onSend).not.toHaveBeenCalled();
    expect(editor).toHaveTextContent('hola');
  });

  it('un solo botón: las tres pestañas en el mismo popup, sin botones sueltos', async () => {
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />);
    for (const gone of ['Regalo', 'Elegir un GIF', 'Emojis del servidor', 'Insertar emoji'])
      expect(screen.queryByRole('button', { name: gone })).not.toBeInTheDocument();

    await openTab('Emojis');
    expect(screen.getByRole('tab', { name: 'Emojis' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('searchbox', { name: 'Buscar emoji' })).toBeInTheDocument();
    const kinds = screen.getByRole('tablist', { name: 'Tipo de contenido' });
    expect(
      within(kinds)
        .getAllByRole('tab')
        .map((tab) => tab.getAttribute('aria-selected')),
    ).toEqual(['true', 'false', 'false']);

    await userEvent.click(screen.getByRole('tab', { name: 'GIFs' }));
    expect(await screen.findByRole('searchbox', { name: 'Buscar GIFs' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Buscar emoji' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Personalizados' }));
    expect(await screen.findByText('Emojis personalizados')).toBeInTheDocument();
    // Solo un popup abierto.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('recuerda la última pestaña al volver a abrir', async () => {
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />);
    await openTab('GIFs');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Emojis y GIFs' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Emojis y GIFs' }));
    expect(await screen.findByRole('tab', { name: 'GIFs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('sin onSendGif no hay pestaña GIFs, y deshabilitado no se puede abrir', async () => {
    const { rerender } = render(<DirectMessageInput onSend={vi.fn()} recipientName="Ana" />);
    await userEvent.click(screen.getByRole('button', { name: 'Emojis y GIFs' }));
    expect(await screen.findByRole('tab', { name: 'Emojis' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'GIFs' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');

    rerender(
      <DirectMessageInput disabled onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />,
    );
    expect(screen.getByRole('button', { name: 'Emojis y GIFs' })).toBeDisabled();
  });

  it('elegir un emoji lo inserta y cierra el popup', async () => {
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />);
    await openTab('Emojis');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar emoji' }), 'pulgar');
    const [first] = await screen.findAllByRole('option');
    await userEvent.click(first);
    expect(screen.queryByRole('dialog', { name: 'Emojis y GIFs' })).not.toBeInTheDocument();
  });

  it('si el envío falla muestra el error en el pie', async () => {
    const onSendGif = vi.fn().mockRejectedValue(new Error('No se pudo enviar el GIF.'));
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={onSendGif} recipientName="Ana" />);

    await openTab('GIFs');
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(await screen.findByText('No se pudo enviar el GIF.')).toBeInTheDocument();
  });
});
