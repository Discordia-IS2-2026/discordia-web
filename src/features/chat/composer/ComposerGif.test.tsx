import { render, screen, waitFor } from '@testing-library/react';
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

describe('botón GIF del composer', () => {
  it('en un MD: abre el selector y elegir un GIF lo manda y cierra el selector', async () => {
    const onSendGif = vi.fn().mockResolvedValue(undefined);
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={onSendGif} recipientName="Ana" />);

    await userEvent.click(screen.getByRole('button', { name: 'Elegir un GIF' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(onSendGif).toHaveBeenCalledWith(gif);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Selector de GIFs' })).not.toBeInTheDocument(),
    );
  });

  it('en un canal: lo mismo, y el texto escrito queda en el campo', async () => {
    const onSendGif = vi.fn().mockResolvedValue(undefined);
    const onSend = vi.fn();
    render(<MessageInput channelName="general" onSend={onSend} onSendGif={onSendGif} />);
    const editor = screen.getByLabelText('Mensaje para #general');
    editor.appendChild(document.createTextNode('hola'));

    await userEvent.click(screen.getByRole('button', { name: 'Elegir un GIF' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(onSendGif).toHaveBeenCalledWith(gif);
    expect(onSend).not.toHaveBeenCalled();
    expect(editor).toHaveTextContent('hola');
  });

  it('abrir el de GIFs cierra el de emojis', async () => {
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />);

    await userEvent.click(screen.getByRole('button', { name: 'Insertar emoji' }));
    expect(await screen.findByRole('dialog', { name: 'Selector de emojis' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Elegir un GIF' }));

    expect(await screen.findByRole('dialog', { name: 'Selector de GIFs' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Selector de emojis' })).not.toBeInTheDocument();
  });

  it('sin onSendGif no hay botón, y deshabilitado no se puede abrir', () => {
    const { rerender } = render(<DirectMessageInput onSend={vi.fn()} recipientName="Ana" />);
    expect(screen.queryByRole('button', { name: 'Elegir un GIF' })).not.toBeInTheDocument();

    rerender(
      <DirectMessageInput disabled onSend={vi.fn()} onSendGif={vi.fn()} recipientName="Ana" />,
    );
    expect(screen.getByRole('button', { name: 'Elegir un GIF' })).toBeDisabled();
  });

  it('si el envío falla muestra el error en el pie', async () => {
    const onSendGif = vi.fn().mockRejectedValue(new Error('No se pudo enviar el GIF.'));
    render(<DirectMessageInput onSend={vi.fn()} onSendGif={onSendGif} recipientName="Ana" />);

    await userEvent.click(screen.getByRole('button', { name: 'Elegir un GIF' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Gato bailando' }));

    expect(await screen.findByText('No se pudo enviar el GIF.')).toBeInTheDocument();
  });
});
