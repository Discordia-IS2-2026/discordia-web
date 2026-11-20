import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RoomParticipantTile } from './VoiceRoomTile';
import { VoiceParticipantList } from './VoiceParticipantList';
import { VolumeControl } from './VolumeControl';

describe('VolumeControl', () => {
  it('abre el deslizador, cambia el volumen y se cierra con Escape', async () => {
    const onChange = vi.fn();
    render(<VolumeControl name="MusicBot" onChange={onChange} volume={1} />);

    const button = screen.getByRole('button', { name: 'Volumen de MusicBot: 100%' });
    await userEvent.click(button);
    const slider = screen.getByRole('slider', { name: 'Volumen de MusicBot' });
    expect(slider).toHaveFocus();

    fireEvent.change(slider, { target: { value: '35' } });
    expect(onChange).toHaveBeenCalledWith(0.35);

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('slider')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('Restablecer vuelve al 100% (y está deshabilitado si ya está al 100%)', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<VolumeControl name="Beto" onChange={onChange} volume={1} />);
    await userEvent.click(screen.getByRole('button', { name: /Volumen de Beto/ }));
    expect(screen.getByRole('button', { name: 'Restablecer' })).toBeDisabled();

    rerender(<VolumeControl name="Beto" onChange={onChange} volume={0.4} />);
    expect(screen.getByText('40%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('un click afuera lo cierra', async () => {
    render(
      <>
        <VolumeControl name="Beto" onChange={vi.fn()} volume={1} />
        <p>afuera</p>
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Volumen de Beto/ }));
    await userEvent.click(screen.getByText('afuera'));
    expect(screen.queryByRole('slider')).toBeNull();
  });
});

describe('Volumen por participante: lista y tarjeta', () => {
  const people = [
    { userId: 'me', name: 'Yo', avatarUrl: null, muted: false, joinedAt: '2026-11-06T12:00:00Z' },
    {
      userId: 'bot',
      name: 'MusicBot',
      avatarUrl: null,
      muted: false,
      joinedAt: '2026-11-06T12:00:00Z',
    },
  ];

  it('la lista ofrece el volumen de los demás (bot incluido), no el propio', async () => {
    const onVolumeChange = vi.fn();
    render(
      <VoiceParticipantList
        localVolumes={{ bot: 0.2 }}
        onVolumeChange={onVolumeChange}
        participants={people}
        selfId="me"
      />,
    );
    expect(screen.queryByRole('button', { name: /Volumen de Yo/ })).toBeNull();
    expect(screen.getByText('20%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Volumen de MusicBot: 20%' }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '80' } });
    expect(onVolumeChange).toHaveBeenCalledWith('bot', 0.8);
  });

  it('en canales donde no estoy conectado no se ofrece', () => {
    render(<VoiceParticipantList participants={people} />);
    expect(screen.queryByRole('button', { name: /Volumen de/ })).toBeNull();
  });

  it('la tarjeta de otro muestra el control y el porcentaje; la mía no', () => {
    const tile = (isLocal: boolean) => (
      <RoomParticipantTile
        muted={false}
        onVolumeChange={vi.fn()}
        participant={{
          identity: isLocal ? 'me' : 'bot',
          name: isLocal ? 'Yo' : 'MusicBot',
          avatarUrl: null,
          isLocal,
          camera: null,
        }}
        speaking={false}
        volume={0.5}
      />
    );
    const { rerender } = render(tile(false));
    expect(screen.getByRole('button', { name: 'Volumen de MusicBot: 50%' })).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    rerender(tile(true));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
