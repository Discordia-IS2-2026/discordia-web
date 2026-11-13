import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RoomParticipantTile } from './VoiceRoomTile';
import { VoiceParticipantList } from './VoiceParticipantList';

describe('Silenciar localmente: lista de participantes', () => {
  const people = [
    { userId: 'me', name: 'Yo', avatarUrl: null, muted: false, joinedAt: '2026-11-06T12:00:00Z' },
    {
      userId: 'beto',
      name: 'Beto',
      avatarUrl: null,
      muted: false,
      joinedAt: '2026-11-06T12:00:00Z',
    },
  ];

  it('ofrece silenciar a los demás (no a uno mismo) y lo ejecuta', async () => {
    const toggle = vi.fn();
    render(
      <VoiceParticipantList
        locallyMuted={{}}
        onToggleLocalMute={toggle}
        participants={people}
        selfId="me"
      />,
    );
    expect(screen.queryByRole('button', { name: /Silenciar a Yo/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Silenciar a Beto (solo para ti)' }));
    expect(toggle).toHaveBeenCalledWith('beto');
  });

  it('un silenciado se ve marcado y el botón lo reactiva (CA2)', async () => {
    const toggle = vi.fn();
    render(
      <VoiceParticipantList
        locallyMuted={{ beto: true }}
        onToggleLocalMute={toggle}
        participants={people}
        selfId="me"
      />,
    );
    const button = screen.getByRole('button', { name: 'Dejar de silenciar a Beto' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(toggle).toHaveBeenCalledWith('beto');
  });

  it('en canales donde no estoy conectado no se ofrece', () => {
    render(<VoiceParticipantList participants={people} />);
    expect(screen.queryByRole('button', { name: /Silenciar a/ })).toBeNull();
  });
});

describe('Silenciar localmente: tarjeta de la sala', () => {
  const participant = (isLocal: boolean) => ({
    identity: isLocal ? 'me' : 'beto',
    name: isLocal ? 'Yo' : 'Beto',
    avatarUrl: null,
    isLocal,
    camera: null,
  });

  it('muestra el botón en las tarjetas de otros y marca el estado', async () => {
    const toggle = vi.fn();
    render(
      <RoomParticipantTile
        locallyMuted
        muted={false}
        onToggleLocalMute={toggle}
        participant={participant(false)}
        speaking={false}
      />,
    );
    expect(screen.getByRole('img', { name: 'Silenciado solo para ti' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dejar de silenciar a Beto' }));
    expect(toggle).toHaveBeenCalled();
  });

  it('no hay botón en mi propia tarjeta', () => {
    render(
      <RoomParticipantTile
        muted={false}
        onToggleLocalMute={vi.fn()}
        participant={participant(true)}
        speaking={false}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
