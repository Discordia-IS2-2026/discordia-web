import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Core from '@discordia/core';
import type { PresenceChoice, UserPresenceStatus } from '@discordia/core';

import { UserPanel } from './UserPanel';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const state = vi.hoisted(() => ({
  choice: 'auto' as PresenceChoice,
  presence: {} as Record<string, UserPresenceStatus>,
}));

vi.mock('@discordia/core', async (original) => ({
  ...(await original<typeof Core>()),
  useAuth: () => ({ user: { id: ME, name: 'Ana' } }),
  useUserProfiles: () => ({}),
  usePresenceControls: () => ({ choice: state.choice }),
  useUserPresence: () => ({ presence: state.presence, activities: {}, isConnected: true }),
}));

const renderPanel = () =>
  render(
    <MemoryRouter>
      <UserPanel onOpenProfile={vi.fn()} />
    </MemoryRouter>,
  );

describe('UserPanel: estado propio', () => {
  beforeEach(() => {
    state.choice = 'auto';
    state.presence = {};
  });

  it('en automático muestra Ausente cuando presence te marca inactivo', () => {
    state.presence = { [ME]: 'idle' };
    renderPanel();
    const profile = screen.getByRole('button', { name: 'Ver perfil de Ana' });
    expect(profile).toHaveTextContent('Ausente');
    expect(profile.querySelector('.bg-status-away')).not.toBeNull();
  });

  it('en automático y activo muestra En línea', () => {
    state.presence = { [ME]: 'online' };
    renderPanel();
    expect(screen.getByRole('button', { name: 'Ver perfil de Ana' })).toHaveTextContent('En línea');
  });

  it('la elección manual manda sobre lo que informa presence', () => {
    state.choice = 'dnd';
    state.presence = { [ME]: 'idle' };
    const { unmount } = renderPanel();
    expect(screen.getByRole('button', { name: 'Ver perfil de Ana' })).toHaveTextContent(
      'No molestar',
    );
    unmount();

    state.choice = 'invisible';
    renderPanel();
    const profile = screen.getByRole('button', { name: 'Ver perfil de Ana' });
    expect(profile).toHaveTextContent('Invisible');
    expect(profile.querySelector('.bg-status-offline')).not.toBeNull();
  });
});
