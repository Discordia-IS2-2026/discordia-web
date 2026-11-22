import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuthProvider,
  configureDiscordia,
  createMemoryStorage,
  storeSession,
} from '@discordia/core';
import type { AuthSession } from '@discordia/core';

import { applyAppearance } from '../theme/applyTheme';
import { ThemeProvider } from '../theme/ThemeProvider';
import { AppearancePage } from './AppearancePage';

const session: AuthSession = {
  user: { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user', created_at: '' },
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 900,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fakeBackend(saved = { theme: 'default', custom_accent: null, custom_background: null }) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/users/me')
      return json({ ...session.user, bio: null, avatar_url: null, appearance: saved });
    if (path === '/users/me/appearance' && init?.method === 'PUT') {
      const body = JSON.parse(init.body as string);
      return json({
        theme: body.theme,
        custom_accent: body.custom_accent ?? saved.custom_accent,
        custom_background: body.custom_background ?? saved.custom_background,
      });
    }
    throw new Error(`fetch inesperado: ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  const saves = () =>
    fetch.mock.calls
      .filter(([url]) => new URL(url).pathname === '/users/me/appearance')
      .map(([, init]) => JSON.parse(init?.body as string));
  return { saves };
}

function renderPage() {
  return render(
    <AuthProvider>
      <ThemeProvider>
        <MemoryRouter>
          <AppearancePage />
        </MemoryRouter>
      </ThemeProvider>
    </AuthProvider>,
  );
}

const primary = () => document.documentElement.style.getPropertyValue('--color-primary-500');

beforeEach(() => {
  configureDiscordia({
    apiUrl: 'https://gateway.example',
    messagingUrl: 'https://messaging.example',
    storage: createMemoryStorage(),
  });
  storeSession(session);
  window.localStorage.clear();
});

afterEach(() => {
  applyAppearance(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Apariencia', () => {
  it('aplica el tema guardado en la cuenta al iniciar', async () => {
    fakeBackend({ theme: 'spooky', custom_accent: null, custom_background: null });
    renderPage();

    await waitFor(() => expect(primary()).toBe('#f26b0f'));
    expect(screen.getByRole('button', { name: /Spooky/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('elegir un tema lo aplica al instante y lo guarda en la cuenta', async () => {
    const user = userEvent.setup();
    const { saves } = fakeBackend();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /Navideño/ }));

    expect(primary()).toBe('#d92626');
    await screen.findByText('Tema guardado en tu cuenta.');
    expect(saves()).toEqual([{ theme: 'christmas' }]);
    expect(JSON.parse(window.localStorage.getItem('discordia:appearance')!).theme).toBe(
      'christmas',
    );
  });

  it('el tema personalizado muestra la vista previa y guarda los dos colores', async () => {
    const user = userEvent.setup();
    const { saves } = fakeBackend();
    renderPage();

    fireEvent.change(await screen.findByLabelText('Acento (hexadecimal)'), {
      target: { value: '#22aa55' },
    });
    fireEvent.change(screen.getByLabelText('Fondo (hexadecimal)'), {
      target: { value: '#050505' },
    });
    expect(primary()).toBe('#22aa55');

    await user.click(screen.getByRole('button', { name: 'Usar este tema' }));

    await screen.findByText('Tema guardado en tu cuenta.');
    expect(saves()).toEqual([
      { theme: 'custom', custom_accent: '#22aa55', custom_background: '#050505' },
    ]);
  });

  it('no deja usar un fondo claro, porque el texto no se leería', async () => {
    fakeBackend();
    renderPage();

    fireEvent.change(await screen.findByLabelText('Fondo (hexadecimal)'), {
      target: { value: '#f5f5f5' },
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Ese fondo es muy claro');
    expect(screen.getByRole('button', { name: 'Usar este tema' })).toBeDisabled();
    expect(primary()).toBe('');
  });

  it('si no se puede guardar, vuelve al tema anterior y avisa', async () => {
    const user = userEvent.setup();
    fakeBackend({ theme: 'neon', custom_accent: null, custom_background: null });
    renderPage();
    await waitFor(() => expect(primary()).toBe('#00a8e8'));
    vi.mocked(fetch).mockImplementationOnce(async () => json({ detail: 'caído' }, 500));

    await user.click(screen.getByRole('button', { name: /Synthwave/ }));

    await screen.findByText('No pudimos guardar el tema. Intentá de nuevo.');
    expect(primary()).toBe('#00a8e8');
  });
});
