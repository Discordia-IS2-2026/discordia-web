import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as CoreNamespace from '@discordia/core';
import { PublicProfileModal } from './PublicProfileModal';

const mocks = vi.hoisted(() => ({
  usePublicProfile: vi.fn(),
  useCommonServers: vi.fn(),
  useUserPresence: vi.fn(),
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    usePublicProfile: mocks.usePublicProfile,
    useCommonServers: mocks.useCommonServers,
    useUserPresence: mocks.useUserPresence,
  };
});

const profile = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  name: 'Beto Gomez',
  avatar_url: null,
  bio: 'Descripcion publica',
};

beforeEach(() => {
  mocks.usePublicProfile.mockReturnValue({
    profile,
    isLoading: false,
    notFound: false,
    error: null,
    reload: vi.fn(),
  });
  mocks.useCommonServers.mockReturnValue({
    servers: [{ id: 'server-1', name: 'Discordia', iconUrl: null }],
    isLoading: false,
    error: null,
    reload: vi.fn(),
  });
  mocks.useUserPresence.mockReturnValue({ presence: { [profile.id]: 'online' } });
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('PublicProfileModal', () => {
  it('muestra solo los datos publicos y los servidores en comun', () => {
    render(<PublicProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Beto Gomez' })).toBeInTheDocument();
    expect(screen.getByText('Descripcion publica')).toBeInTheDocument();
    expect(screen.getByText('En línea')).toBeInTheDocument();
    expect(screen.getByText('Discordia')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it('avisa cuando no hay servidores en comun', () => {
    mocks.useCommonServers.mockReturnValue({
      servers: [],
      isLoading: false,
      error: null,
      reload: vi.fn(),
    });

    render(<PublicProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('No tienen servidores en común.')).toBeInTheDocument();
  });

  it('muestra el estado no disponible sin datos del perfil', () => {
    mocks.usePublicProfile.mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: true,
      error: null,
      reload: vi.fn(),
    });

    render(<PublicProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('Perfil no disponible')).toBeInTheDocument();
    expect(screen.queryByText('Descripcion publica')).not.toBeInTheDocument();
  });

  it('permite reintentar y cerrar', () => {
    const reload = vi.fn();
    const onClose = vi.fn();
    mocks.usePublicProfile.mockReturnValue({
      profile: null,
      isLoading: false,
      notFound: false,
      error: 'No pudimos cargar este perfil.',
      reload,
    });

    render(<PublicProfileModal userId={profile.id} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar perfil' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
