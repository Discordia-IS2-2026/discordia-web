import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, gifsApi } from '@discordia/core';
import type { Gif, GifPage } from '@discordia/core';

import { GIF_SEARCH_DEBOUNCE_MS, GifPicker } from './GifPicker';

const gif = (id: string, title = `GIF ${id}`): Gif => ({
  id,
  title,
  url: `https://media2.giphy.com/media/${id}/giphy.mp4`,
  previewUrl: `https://media2.giphy.com/media/${id}/200.mp4`,
  stillUrl: `https://media2.giphy.com/media/${id}/giphy_s.gif`,
  gifUrl: `https://media2.giphy.com/media/${id}/200.gif`,
  previewGifUrl: `https://media2.giphy.com/media/${id}/100.gif`,
  width: 480,
  height: 270,
  sizeBytes: 1000,
});

const page = (ids: string[], next: number | null = null): GifPage => ({
  results: ids.map((id) => gif(id)),
  next,
});

beforeEach(() => {
  vi.spyOn(gifsApi, 'trending').mockResolvedValue(page(['t1', 't2']));
  vi.spyOn(gifsApi, 'search').mockResolvedValue(page(['s1']));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('GifPicker', () => {
  it('al abrir muestra tendencias y la atribución de GIPHY', async () => {
    render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);

    expect(await screen.findByRole('button', { name: 'GIF t1' })).toBeInTheDocument();
    expect(screen.getByText('Tendencias')).toBeInTheDocument();
    expect(screen.getByText('Powered by GIPHY')).toBeInTheDocument();
    expect(screen.getByLabelText('Buscar GIFs')).toHaveFocus();
    expect(gifsApi.trending).toHaveBeenCalledWith(0, expect.any(AbortSignal));
  });

  it('busca recién cuando se deja de escribir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);
    await screen.findByRole('button', { name: 'GIF t1' });

    const input = screen.getByLabelText('Buscar GIFs');
    fireEvent.change(input, { target: { value: 'ga' } });
    fireEvent.change(input, { target: { value: 'gato' } });
    expect(gifsApi.search).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTime(GIF_SEARCH_DEBOUNCE_MS));

    expect(await screen.findByRole('button', { name: 'GIF s1' })).toBeInTheDocument();
    expect(gifsApi.search).toHaveBeenCalledTimes(1);
    expect(gifsApi.search).toHaveBeenCalledWith('gato', 0, expect.any(AbortSignal));
    expect(screen.getByText('Resultados para “gato”')).toBeInTheDocument();
  });

  it('elegir un GIF lo devuelve completo', async () => {
    const onSelect = vi.fn();
    render(<GifPicker onClose={vi.fn()} onSelect={onSelect} />);

    await userEvent.click(await screen.findByRole('button', { name: 'GIF t2' }));

    expect(onSelect).toHaveBeenCalledWith(gif('t2'));
  });

  it('"Ver más" pide la página siguiente y no repite GIFs', async () => {
    vi.mocked(gifsApi.trending)
      .mockResolvedValueOnce(page(['t1', 't2'], 2))
      .mockResolvedValueOnce(page(['t2', 't3']));
    render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Ver más' }));

    expect(await screen.findByRole('button', { name: 'GIF t3' })).toBeInTheDocument();
    expect(gifsApi.trending).toHaveBeenLastCalledWith(2, expect.any(AbortSignal));
    expect(screen.getAllByRole('button', { name: 'GIF t2' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
  });

  it('sin resultados lo dice', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(gifsApi.search).mockResolvedValue(page([]));
    render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);
    await screen.findByRole('button', { name: 'GIF t1' });

    fireEvent.change(screen.getByLabelText('Buscar GIFs'), { target: { value: 'zzzz' } });
    await act(async () => vi.advanceTimersByTime(GIF_SEARCH_DEBOUNCE_MS));

    expect(await screen.findByText('No encontramos GIFs para “zzzz”.')).toBeInTheDocument();
  });

  it('si GIPHY no está configurado muestra el error en castellano', async () => {
    vi.mocked(gifsApi.trending).mockRejectedValue(
      new ApiError('x', 503, { error: { code: 'gifs_unavailable', message: 'x' } }),
    );
    render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Los GIFs no están disponibles.');
  });

  it('Escape cierra', async () => {
    const onClose = vi.fn();
    render(<GifPicker onClose={onClose} onSelect={vi.fn()} />);
    await screen.findByRole('button', { name: 'GIF t1' });

    fireEvent.keyDown(screen.getByLabelText('Buscar GIFs'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });

  it('con "reducir movimiento" muestra cuadros fijos en lugar de videos', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { container } = render(<GifPicker onClose={vi.fn()} onSelect={vi.fn()} />);
    await screen.findByRole('button', { name: 'GIF t1' });

    expect(container.querySelector('video')).toBeNull();
    await waitFor(() =>
      expect(container.querySelector('img')).toHaveAttribute('src', gif('t1').stillUrl),
    );
    vi.unstubAllGlobals();
  });
});
