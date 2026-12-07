import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDiscordia } from '../config';
import { createMemoryStorage } from '../storage';
import { storeSession } from '../auth/authStorage';
import { connectionsApi, parseSpotifyCallbackResult, spotifyCallbackMessage } from './connections';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(response: Response) {
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'http://gw.test',
    messagingUrl: 'http://msg.test',
    storage: createMemoryStorage(),
  });
  storeSession({
    user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
    access_token: 'access',
    refresh_token: 'refresh',
    expires_in: 900,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connectionsApi', () => {
  it('list pide /users/connections con el token', async () => {
    const fetch = stubFetch(json({ spotify_enabled: true, connections: [] }));

    await expect(connectionsApi.list()).resolves.toEqual({
      spotify_enabled: true,
      connections: [],
    });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://gw.test/users/connections');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer access');
  });

  it('startSpotify devuelve la URL de autorización', async () => {
    const fetch = stubFetch(json({ authorize_url: 'https://accounts.spotify.com/authorize?x=1' }));

    const { authorize_url } = await connectionsApi.startSpotify();

    expect(authorize_url).toBe('https://accounts.spotify.com/authorize?x=1');
    expect(fetch.mock.calls[0][0]).toBe('http://gw.test/users/connections/spotify/start');
    expect(fetch.mock.calls[0][1].method).toBe('POST');
  });

  it('setSpotifyShowActivity manda PATCH con show_activity', async () => {
    const fetch = stubFetch(
      json({
        provider: 'spotify',
        display_name: 'ana',
        show_activity: false,
        status: 'active',
        connected_at: '',
      }),
    );

    await connectionsApi.setSpotifyShowActivity(false);

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://gw.test/users/connections/spotify');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ show_activity: false });
  });

  it('disconnectSpotify manda DELETE', async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));

    await connectionsApi.disconnectSpotify();

    expect(fetch.mock.calls[0][1].method).toBe('DELETE');
  });
});

describe('vuelta del OAuth de Spotify', () => {
  it('reconoce los tres resultados y descarta el resto', () => {
    expect(parseSpotifyCallbackResult('connected')).toBe('connected');
    expect(parseSpotifyCallbackResult('denied')).toBe('denied');
    expect(parseSpotifyCallbackResult('error')).toBe('error');
    expect(parseSpotifyCallbackResult('otra-cosa')).toBeNull();
    expect(parseSpotifyCallbackResult(null)).toBeNull();
  });

  it('tiene un mensaje para cada resultado', () => {
    expect(spotifyCallbackMessage('connected')).toMatch(/Conectaste/);
    expect(spotifyCallbackMessage('denied')).toMatch(/Cancelaste/);
    expect(spotifyCallbackMessage('error')).toMatch(/No pudimos/);
  });
});
