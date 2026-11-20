import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as CoreNamespace from '@discordia/core';
import { MemberProfileModal } from './MemberProfileModal';

// Badge HTTP/session behavior is covered by MemberPremiumBadge.test.tsx.
vi.mock('../premium/usePublicPremiumBadge', () => ({
  usePublicPremiumBadge: () => ({ premium: false, status: 'ready', reload: vi.fn() }),
}));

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
  custom_status: null as string | null,
  custom_status_emoji: null as string | null,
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
  mocks.useUserPresence.mockReturnValue({ presence: { [profile.id]: 'online' }, activities: {} });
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

const song = {
  kind: 'spotify' as const,
  title: 'Lamento boliviano',
  artist: 'Enanitos Verdes',
  album: 'Big Bang',
  albumArtUrl: 'https://i.scdn.co/image/cover',
  trackUrl: 'https://open.spotify.com/track/xyz',
  isPlaying: true,
  updatedAt: '2026-11-20T12:00:00.000Z',
};

describe('MemberProfileModal: escuchando en Spotify', () => {
  it('muestra tema, artista, álbum y carátula, con link a Spotify', () => {
    mocks.useUserPresence.mockReturnValue({
      presence: { [profile.id]: 'online' },
      activities: { [profile.id]: song },
    });
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    const card = screen.getByRole('region', { name: 'Escuchando Spotify' });
    expect(card).toHaveTextContent('Lamento boliviano');
    expect(card).toHaveTextContent('de Enanitos Verdes');
    expect(card).toHaveTextContent('en Big Bang');
    expect(screen.getByRole('link', { name: 'Lamento boliviano' })).toHaveAttribute(
      'href',
      'https://open.spotify.com/track/xyz',
    );
    expect(screen.getByRole('img', { name: 'Portada de Big Bang' })).toHaveAttribute(
      'src',
      'https://i.scdn.co/image/cover',
    );
  });

  it('en pausa lo indica, y no enlaza URLs que no sean de Spotify', () => {
    mocks.useUserPresence.mockReturnValue({
      presence: { [profile.id]: 'online' },
      activities: { [profile.id]: { ...song, isPlaying: false, trackUrl: 'javascript:alert(1)' } },
    });
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByRole('region', { name: 'Spotify en pausa' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Lamento boliviano' })).toBeNull();
    expect(screen.getByText('Lamento boliviano')).toBeInTheDocument();
  });

  it('sin actividad no muestra la tarjeta', () => {
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.queryByRole('region', { name: /Spotify/ })).toBeNull();
  });
});

describe('MemberProfileModal', () => {
  it('muestra solo los datos publicos y los servidores en comun', () => {
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Beto Gomez' })).toBeInTheDocument();
    expect(screen.getByText('Descripcion publica')).toBeInTheDocument();
    expect(screen.getByText('En línea')).toBeInTheDocument();
    expect(screen.getByText('Discordia')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it('muestra el estado personalizado junto al nombre (CA1)', () => {
    mocks.usePublicProfile.mockReturnValue({
      profile: { ...profile, custom_status: 'Programando el TP' },
      isLoading: false,
      notFound: false,
      error: null,
      reload: vi.fn(),
    });

    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('Programando el TP')).toBeInTheDocument();
  });

  it('muestra el emoji del estado junto al texto (CA1)', () => {
    mocks.usePublicProfile.mockReturnValue({
      profile: {
        ...profile,
        custom_status: 'Programando el TP',
        custom_status_emoji: '💻',
      },
      isLoading: false,
      notFound: false,
      error: null,
      reload: vi.fn(),
    });

    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('💻 Programando el TP')).toBeInTheDocument();
  });

  it('muestra un estado solo con emoji (CA1)', () => {
    mocks.usePublicProfile.mockReturnValue({
      profile: { ...profile, custom_status: null, custom_status_emoji: '🔥' },
      isLoading: false,
      notFound: false,
      error: null,
      reload: vi.fn(),
    });

    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('🔥')).toBeInTheDocument();
  });

  it('no muestra texto de estado si el usuario no configuro uno (CA2)', () => {
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.queryByText(/programando/i)).not.toBeInTheDocument();
    expect(document.querySelector('[data-custom-status]')).toBeNull();
  });

  it('deja de mostrar el estado cuando se elimina (CA3)', () => {
    mocks.usePublicProfile.mockReturnValue({
      profile: { ...profile, custom_status: 'Estado temporal' },
      isLoading: false,
      notFound: false,
      error: null,
      reload: vi.fn(),
    });

    const view = render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);
    expect(screen.getByText('Estado temporal')).toBeInTheDocument();

    mocks.usePublicProfile.mockReturnValue({
      profile: { ...profile, custom_status: null },
      isLoading: false,
      notFound: false,
      error: null,
      reload: vi.fn(),
    });
    view.rerender(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.queryByText('Estado temporal')).not.toBeInTheDocument();
  });

  it('avisa cuando no hay servidores en comun', () => {
    mocks.useCommonServers.mockReturnValue({
      servers: [],
      isLoading: false,
      error: null,
      reload: vi.fn(),
    });

    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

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

    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.getByText('Perfil no disponible')).toBeInTheDocument();
    expect(screen.getByText('Este perfil no está disponible.')).toBeInTheDocument();
    expect(
      screen.getByText('La cuenta puede haber sido suspendida o eliminada.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Descripcion publica')).not.toBeInTheDocument();
  });

  it('ofrece mandar MD sin cargar mensajes en el perfil', () => {
    const onSendDirectMessage = vi.fn();

    render(
      <MemberProfileModal
        onClose={vi.fn()}
        onSendDirectMessage={onSendDirectMessage}
        userId={profile.id}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mandar MD' }));

    expect(onSendDirectMessage).toHaveBeenCalledWith(profile.id);
    expect(screen.queryByText(/mensaje anterior|historial/i)).not.toBeInTheDocument();
  });

  it('no muestra la accion de MD si no se provee el handler', () => {
    render(<MemberProfileModal userId={profile.id} onClose={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Mandar MD' })).not.toBeInTheDocument();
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

    render(<MemberProfileModal userId={profile.id} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar perfil' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
