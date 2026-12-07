import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext, clearUserProfilesCache, usersApi } from '@discordia/core';
import type { AuthContextValue } from '@discordia/core';

import type { AppShellContextValue } from '../../hooks/useAppShell';
import { AccountSettingsLayout } from './AccountSettingsLayout';
import { useAccountSettingsReturnPath } from './useAccountSettingsReturnPath';

const auth: AuthContextValue = {
  user: {
    id: 'me',
    name: 'Luka',
    email: 'luka@test.local',
    role: 'user',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  accessToken: 'token',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{`${location.pathname}${location.search}`}</span>;
}

/** Como AppShell: recuerda la última ruta fuera de ajustes y la pasa por el contexto. */
function FakeShell() {
  const accountSettingsReturnPath = useAccountSettingsReturnPath();
  const context = { accountSettingsReturnPath } as AppShellContextValue;
  return (
    <>
      <nav aria-label="Servidores">rail</nav>
      <LocationProbe />
      <Outlet context={context} />
    </>
  );
}

/** Lo que se ve fuera de ajustes, con los accesos a cada sección. */
function Outside({ name }: { name: string }) {
  return (
    <div>
      <p>{name}</p>
      <Link to="/settings/security">Ir a Seguridad</Link>
      <Link to="/points">Ir a Puntos</Link>
      <Link to="/status">Ver estado</Link>
    </div>
  );
}

const renderAt = (path: string) =>
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<FakeShell />}>
            <Route path="messages" element={<Outside name="Mensajes directos" />} />
            <Route path="servers/:serverId" element={<Outside name="Servidor" />} />
            <Route element={<AccountSettingsLayout />}>
              <Route path="settings/security" element={<h2>Página de seguridad</h2>} />
              <Route path="settings/appearance" element={<h2>Página de apariencia</h2>} />
              <Route path="settings/sounds" element={<h2>Página de sonidos</h2>} />
              <Route path="points" element={<h2>Página de puntos</h2>} />
              <Route path="points/return" element={<h2>Volviendo de Mercado Pago</h2>} />
              <Route path="status" element={<h2>Página de estado</h2>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

const location = () => screen.getByTestId('location').textContent;
const panel = () => screen.getByRole('dialog', { name: 'Ajustes de la cuenta' });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  clearUserProfilesCache();
  vi.spyOn(usersApi, 'getByIds').mockResolvedValue([
    { id: 'me', name: 'Luka', avatar_url: null },
  ] as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('AccountSettingsLayout', () => {
  it('shows the full-screen panel with the user, "Ajustes de la cuenta" and one entry per section', () => {
    renderAt('/settings/sounds');

    const dialog = panel();
    expect(within(dialog).getByText('Luka')).toBeInTheDocument();
    expect(within(dialog).getByText('Ajustes de la cuenta', { selector: 'p' })).toBeInTheDocument();
    const nav = within(dialog).getByRole('tablist', { name: 'Secciones de ajustes de la cuenta' });
    expect(
      within(nav)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Seguridad', 'Apariencia', 'Sonidos', 'Puntos', 'Estado de la plataforma']);
    expect(within(nav).getByRole('tab', { name: 'Sonidos' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(dialog).getByRole('tabpanel')).toHaveTextContent('Página de sonidos');
    expect(
      within(dialog).getByRole('button', { name: 'Cerrar ajustes de la cuenta' }),
    ).toBeInTheDocument();
  });

  it('keeps the URLs: each section navigates to its own route', async () => {
    const user = userEvent.setup();
    renderAt('/settings/security');

    await user.click(within(panel()).getByRole('tab', { name: 'Apariencia' }));
    expect(location()).toBe('/settings/appearance');
    expect(within(panel()).getByRole('tabpanel')).toHaveTextContent('Página de apariencia');

    await user.click(within(panel()).getByRole('tab', { name: 'Puntos' }));
    expect(location()).toBe('/points');
    expect(within(panel()).getByRole('tab', { name: 'Puntos' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('the Mercado Pago return (/points/return) and the Spotify query open their section', () => {
    const { unmount } = renderAt('/points/return');
    expect(within(panel()).getByRole('tab', { name: 'Puntos' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(panel()).getByRole('tabpanel')).toHaveTextContent('Volviendo de Mercado Pago');
    unmount();

    renderAt('/settings/security?spotify=connected');
    expect(within(panel()).getByRole('tab', { name: 'Seguridad' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(location()).toBe('/settings/security?spotify=connected');
  });

  it('the X goes back to where the user was before entering settings, even after changing sections', async () => {
    const user = userEvent.setup();
    renderAt('/servers/s1?search=messages');

    await user.click(screen.getByRole('link', { name: 'Ir a Seguridad' }));
    await user.click(within(panel()).getByRole('tab', { name: 'Sonidos' }));
    await user.click(within(panel()).getByRole('button', { name: 'Cerrar ajustes de la cuenta' }));

    expect(location()).toBe('/servers/s1?search=messages');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Esc also goes back', async () => {
    const user = userEvent.setup();
    renderAt('/messages');

    await user.click(screen.getByRole('link', { name: 'Ir a Puntos' }));
    expect(panel()).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(location()).toBe('/messages');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('entering directly by URL, the X goes to /messages', async () => {
    const user = userEvent.setup();
    renderAt('/settings/appearance');

    await user.click(within(panel()).getByRole('button', { name: 'Cerrar ajustes de la cuenta' }));

    expect(location()).toBe('/messages');
  });

  it('/status opens "Estado de la plataforma" inside settings, under the "Ayuda" title', () => {
    renderAt('/status');

    const nav = within(panel()).getByRole('tablist', { name: 'Secciones de ajustes de la cuenta' });
    const status = within(nav).getByRole('tab', { name: 'Estado de la plataforma' });
    expect(status).toHaveAttribute('aria-selected', 'true');
    expect(within(panel()).getByRole('tabpanel')).toHaveTextContent('Página de estado');
    // El título de la sección va entre Puntos y Estado de la plataforma.
    const help = within(nav).getByText('Ayuda');
    const points = within(nav).getByRole('tab', { name: 'Puntos' });
    expect(points.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(help.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('from /status, the X and Esc go back to where the user was', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/servers/s1');

    await user.click(screen.getByRole('link', { name: 'Ver estado' }));
    expect(location()).toBe('/status');
    await user.click(within(panel()).getByRole('button', { name: 'Cerrar ajustes de la cuenta' }));
    expect(location()).toBe('/servers/s1');
    unmount();

    renderAt('/messages');
    await user.click(screen.getByRole('link', { name: 'Ver estado' }));
    await user.keyboard('{Escape}');
    expect(location()).toBe('/messages');
  });

  it('on a phone the sections become a row next to the X, like Administrar servidor', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    renderAt('/settings/security');

    const nav = within(panel()).getByRole('tablist', { name: 'Secciones de ajustes de la cuenta' });
    expect(nav).toHaveAttribute('aria-orientation', 'horizontal');
    // Estado de la plataforma, al final de la fila; sin el título "Ayuda", solo un separador.
    expect(within(nav).getAllByRole('tab').at(-1)).toHaveTextContent('Estado de la plataforma');
    expect(within(nav).queryByText('Ayuda')).toBeNull();
    // Sin la columna lateral: la identidad no se muestra en el celular.
    expect(within(panel()).queryByText('Luka')).toBeNull();
  });
});
