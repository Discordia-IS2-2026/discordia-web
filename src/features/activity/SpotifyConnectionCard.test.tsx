import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureDiscordia, createMemoryStorage, storeSession } from '@discordia/core';
import type { UserConnection } from '@discordia/core';

import { SpotifyConnectionCard } from './SpotifyConnectionCard';

const connection: UserConnection = {
  provider: 'spotify',
  display_name: 'ana.musica',
  show_activity: true,
  status: 'active',
  connected_at: '2026-11-20T12:00:00Z',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

type Handler = (init?: RequestInit) => Response | Promise<Response>;

/** Backend falso por "MÉTODO path". */
function fakeBackend(routes: Record<string, Handler>) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(url).pathname}`;
    const handler = routes[key];
    if (!handler) throw new Error(`fetch inesperado: ${key}`);
    return handler(init);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function renderCard(entry = '/settings/security', redirect = vi.fn()) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <SpotifyConnectionCard redirect={redirect} />
      <Location />
    </MemoryRouter>,
  );
  return { redirect };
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

describe('SpotifyConnectionCard', () => {
  it('no muestra nada si el servidor no tiene Spotify configurado', async () => {
    const fetch = fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: false, connections: [] }),
    });
    renderCard();

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Spotify' })).toBeNull());
  });

  it('sin conexión, "Conectar Spotify" pide la URL y manda al usuario a Spotify', async () => {
    fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [] }),
      'POST /users/connections/spotify/start': () =>
        json({ authorize_url: 'https://accounts.spotify.com/authorize?state=abc' }),
    });
    const { redirect } = renderCard();

    expect(await screen.findByText('Sin conectar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Conectar Spotify' }));

    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith('https://accounts.spotify.com/authorize?state=abc'),
    );
  });

  it('si no se puede iniciar la conexión muestra el error y no redirige', async () => {
    fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [] }),
      'POST /users/connections/spotify/start': () =>
        json({ detail: 'Spotify no está disponible.' }, 503),
    });
    const { redirect } = renderCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Conectar Spotify' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Conectar Spotify' })).toBeEnabled();
  });

  it('conectada: muestra la cuenta y el interruptor apaga "mostrar lo que escucho"', async () => {
    const fetch = fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [connection] }),
      'PATCH /users/connections/spotify': (init) =>
        json({ ...connection, ...JSON.parse(init?.body as string) }),
    });
    renderCard();

    expect(await screen.findByText('ana.musica')).toBeInTheDocument();
    expect(screen.getByText('Conectada')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Mostrar lo que escucho' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(toggle);

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(patch?.[1]?.body as string)).toEqual({ show_activity: false });
  });

  it('con needs_reauth avisa y ofrece volver a conectar', async () => {
    fakeBackend({
      'GET /users/connections': () =>
        json({ spotify_enabled: true, connections: [{ ...connection, status: 'needs_reauth' }] }),
    });
    renderCard();

    expect(await screen.findByText('Hay que volver a conectar')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Volvé a conectar/);
    expect(screen.getByRole('button', { name: 'Volver a conectar' })).toBeInTheDocument();
  });

  it('desconectar pide confirmación y vuelve a "Sin conectar"', async () => {
    const fetch = fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [connection] }),
      'DELETE /users/connections/spotify': () => new Response(null, { status: 204 }),
    });
    renderCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Desconectar' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Desconectar' }));

    expect(await screen.findByText('Desconectaste tu cuenta de Spotify.')).toBeInTheDocument();
    expect(screen.getByText('Sin conectar')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('al volver de Spotify muestra el resultado y limpia ?spotify= de la URL', async () => {
    fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [connection] }),
    });
    renderCard('/settings/security?spotify=connected');

    expect(await screen.findByText(/Conectaste tu cuenta de Spotify/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/settings/security'),
    );
  });

  it('si el usuario cancela en Spotify lo dice', async () => {
    fakeBackend({
      'GET /users/connections': () => json({ spotify_enabled: true, connections: [] }),
    });
    renderCard('/settings/security?spotify=denied');

    expect(await screen.findByText('Cancelaste la conexión con Spotify.')).toBeInTheDocument();
  });
});
