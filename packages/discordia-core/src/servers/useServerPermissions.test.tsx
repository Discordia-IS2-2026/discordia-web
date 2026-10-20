import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serversApi } from '../api/servers';
import { AuthContext } from '../auth/AuthContext';
import { clearServerPermissionsCache, useServerPermissions } from './useServerPermissions';
import type { AuthContextValue, RegisteredUser } from '../types/auth';
import type { DefaultPermissions } from '../types/server';

const serverId = 's1';

const user = (id: string, name: string): RegisteredUser => ({
  id,
  name,
  email: `${id}@discordia.test`,
  role: 'user',
  created_at: '2026-01-01T00:00:00.000Z',
});

const authValue = (current: RegisteredUser): AuthContextValue => ({
  user: current,
  accessToken: 'token-1',
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
});

const permissions = (actorPermissions: string[]): DefaultPermissions => ({
  serverId,
  permissions: ['VIEW_CHANNEL', 'SEND_MESSAGES'],
  canManage: actorPermissions.includes('MENTION_EVERYONE'),
  actorPermissions,
});

function Probe() {
  const result = useServerPermissions(serverId);
  return (
    <span data-testid="perms">
      {result.permissions?.actorPermissions?.join(',') ?? 'none'}
    </span>
  );
}

const renderProbe = (current: RegisteredUser) =>
  render(
    <AuthContext.Provider value={authValue(current)}>
      <Probe />
    </AuthContext.Provider>,
  );

describe('useServerPermissions', () => {
  beforeEach(() => {
    clearServerPermissionsCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('vuelve a pedir los permisos al cambiar el usuario autenticado', async () => {
    const getDefaultPermissions = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValueOnce(permissions(['VIEW_CHANNEL', 'SEND_MESSAGES']))
      .mockResolvedValueOnce(
        permissions(['ADMINISTRATOR', 'MENTION_EVERYONE', 'VIEW_CHANNEL']),
      );

    const sofi = user('sofi', 'Sofi');
    const owner = user('owner', 'Max');
    const view = renderProbe(sofi);

    await waitFor(() => {
      expect(screen.getByTestId('perms').textContent).toBe('VIEW_CHANNEL,SEND_MESSAGES');
    });

    view.rerender(
      <AuthContext.Provider value={authValue(owner)}>
        <Probe />
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('perms').textContent).toBe(
        'ADMINISTRATOR,MENTION_EVERYONE,VIEW_CHANNEL',
      );
    });
    expect(getDefaultPermissions).toHaveBeenCalledTimes(2);
  });

  it('no repite el fetch para el mismo usuario', async () => {
    const getDefaultPermissions = vi
      .spyOn(serversApi, 'getDefaultPermissions')
      .mockResolvedValue(permissions(['VIEW_CHANNEL']));

    const sofi = user('sofi', 'Sofi');
    const view = renderProbe(sofi);

    await waitFor(() => {
      expect(screen.getByTestId('perms').textContent).toBe('VIEW_CHANNEL');
    });

    view.rerender(
      <AuthContext.Provider value={authValue(sofi)}>
        <Probe />
      </AuthContext.Provider>,
    );

    expect(getDefaultPermissions).toHaveBeenCalledTimes(1);
  });
});
