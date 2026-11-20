import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { connectionsApi } from '@discordia/core';
import type { ConnectionsResponse } from '@discordia/core';

import { ProfileConnections } from './ProfileConnections';

function renderWith(response: ConnectionsResponse | Error, onNavigate = vi.fn()) {
  const list = vi.spyOn(connectionsApi, 'list');
  if (response instanceof Error) list.mockRejectedValue(response);
  else list.mockResolvedValue(response);
  render(
    <MemoryRouter>
      <ProfileConnections onNavigate={onNavigate} />
    </MemoryRouter>,
  );
  return onNavigate;
}

afterEach(() => vi.restoreAllMocks());

describe('ProfileConnections', () => {
  it('muestra Spotify conectado con el nombre de la cuenta', async () => {
    const onNavigate = renderWith({
      spotify_enabled: true,
      connections: [
        {
          provider: 'spotify',
          display_name: 'luna.music',
          show_activity: true,
          status: 'active',
          connected_at: '2026-11-01T00:00:00Z',
        },
      ],
    });
    expect(await screen.findByText('Spotify')).toBeInTheDocument();
    expect(screen.getByText('luna.music')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Administrar' }));
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it('avisa si hay que volver a conectar', async () => {
    renderWith({
      spotify_enabled: true,
      connections: [
        {
          provider: 'spotify',
          display_name: null,
          show_activity: true,
          status: 'needs_reauth',
          connected_at: '2026-11-01T00:00:00Z',
        },
      ],
    });
    expect(await screen.findByText('Hay que volver a conectar')).toBeInTheDocument();
  });

  it('sin cuentas y con Spotify habilitado ofrece conectarlo', async () => {
    renderWith({ spotify_enabled: true, connections: [] });
    expect(await screen.findByRole('link', { name: 'Conectar Spotify' })).toHaveAttribute(
      'href',
      '/settings/security',
    );
  });

  it('sin Spotify configurado en el servidor dice que no está disponible', async () => {
    renderWith({ spotify_enabled: false, connections: [] });
    expect(
      await screen.findByText('Vincular cuentas todavía no está disponible.'),
    ).toBeInTheDocument();
  });

  it('si falla la carga lo dice', async () => {
    renderWith(new Error('boom'));
    expect(await screen.findByText('No pudimos cargar tus conexiones.')).toBeInTheDocument();
  });
});
