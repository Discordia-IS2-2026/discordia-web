import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiClient } from '../api/client';
import { removeStoredSession, storeSession } from '../auth/authStorage';

beforeEach(() => {
  storeSession({
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    user: { id: 'me', name: 'Me', email: 'me@discordia.test', role: 'user', created_at: '' },
  } as Parameters<typeof storeSession>[0]);
});
afterEach(() => removeStoredSession());
import type { Gif } from '../types/message';
import {
  attachmentsLabel,
  gifAsAttachment,
  gifErrorFromApi,
  gifsApi,
  isGifAttachment,
} from './gifs';

afterEach(() => vi.restoreAllMocks());

const gif: Gif = {
  id: 'abc123',
  title: 'Gato bailando',
  url: 'https://media2.giphy.com/media/abc123/giphy.mp4',
  previewUrl: 'https://media2.giphy.com/media/abc123/200.mp4',
  stillUrl: 'https://media2.giphy.com/media/abc123/giphy_s.gif',
  gifUrl: 'https://media2.giphy.com/media/abc123/200.gif',
  previewGifUrl: 'https://media2.giphy.com/media/abc123/100.gif',
  width: 480,
  height: 270,
  sizeBytes: 1234,
};

const apiError = (status: number, code?: string) =>
  new ApiError('x', status, code ? { error: { code, message: 'x' } } : null);

describe('gifsApi', () => {
  it('pide tendencias y búsquedas paginadas por offset', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ results: [], next: null });

    await gifsApi.trending();
    await gifsApi.search('  gato feliz ', 24);

    expect(get.mock.calls[0]![0]).toBe('/gifs/trending?limit=24&offset=0');
    expect(get.mock.calls[1]![0]).toBe('/gifs/search?q=gato+feliz&limit=24&offset=24');
  });
});

describe('gifErrorFromApi', () => {
  it('traduce los códigos de messaging', () => {
    expect(gifErrorFromApi(apiError(400, 'gif_not_found'))).toEqual({
      message: 'Ese GIF ya no está disponible.',
      rejected: true,
    });
    expect(gifErrorFromApi(apiError(503, 'gifs_unavailable'))?.rejected).toBe(false);
    expect(gifErrorFromApi(apiError(503, 'giphy_unavailable'))?.message).toMatch(/GIPHY/);
    expect(gifErrorFromApi(apiError(429))?.message).toMatch(/Demasiadas/);
  });

  it('null para errores que no son de GIFs', () => {
    expect(gifErrorFromApi(apiError(500, 'internal'))).toBeNull();
    expect(gifErrorFromApi(new Error('x'))).toBeNull();
  });
});

describe('gifAsAttachment', () => {
  it('arma el mismo adjunto que guarda messaging', () => {
    const attachment = gifAsAttachment(gif);
    expect(attachment).toEqual({
      kind: 'gif',
      provider: 'giphy',
      providerId: 'abc123',
      url: gif.url,
      name: 'Gato bailando',
      contentType: 'video/mp4',
      sizeBytes: 1234,
      stillUrl: gif.stillUrl,
      gifUrl: gif.gifUrl,
      width: 480,
      height: 270,
    });
    expect(isGifAttachment(attachment)).toBe(true);
    expect(isGifAttachment({ ...attachment, kind: undefined })).toBe(false);
  });
});

describe('attachmentsLabel', () => {
  const file = { url: 'u', name: 'a.png', contentType: 'image/png', sizeBytes: 1 };
  it('GIF, uno o varios archivos, o nada conocido', () => {
    expect(attachmentsLabel([gifAsAttachment(gif)])).toBe('GIF');
    expect(attachmentsLabel([file])).toBe('Archivo adjunto');
    expect(attachmentsLabel([file, { ...file, url: 'v' }])).toBe('Archivos adjuntos');
    expect(attachmentsLabel(undefined)).toBe('Archivo adjunto');
  });
});
