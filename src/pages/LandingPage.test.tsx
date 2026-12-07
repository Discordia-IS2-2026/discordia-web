import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  AuthProvider,
  configureDiscordia,
  createMemoryStorage,
  storeSession,
} from '@discordia/core';
import type { AuthSession } from '@discordia/core';

import { LandingPage } from './LandingPage';

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

function renderLanding() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route index element={<LandingPage />} />
          <Route path="messages" element={<p>mensajes directos</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
});

describe('LandingPage', () => {
  it('sin sesión muestra la presentación con links a login y registro', () => {
    renderLanding();

    expect(screen.getByRole('heading', { level: 1, name: 'Discordia' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Iniciar sesión' })[0]).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getAllByRole('link', { name: 'Crear cuenta' })[0]).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('con sesión redirige a los mensajes directos', () => {
    storeSession(session);
    renderLanding();

    expect(screen.getByText('mensajes directos')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Discordia' })).not.toBeInTheDocument();
  });
});
