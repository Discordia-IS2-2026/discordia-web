import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SoundPreferencesContext } from '@discordia/core';
import type { SoundPreferences } from '@discordia/core';

const player = vi.hoisted(() => ({ preview: vi.fn(() => () => undefined) }));
vi.mock('../sounds/soundPlayer', () => ({ previewSound: player.preview }));

import { SoundsPage } from './SoundsPage';

const renderPage = (
  preferences: SoundPreferences = {
    call_ringtone: 'thunderstruck',
    call_ringtone_start: 0,
    message_sound: 'pikmin',
  },
  save = vi.fn(async (next: SoundPreferences) => next),
) => {
  render(
    <SoundPreferencesContext.Provider value={{ preferences, save }}>
      <SoundsPage />
    </SoundPreferencesContext.Provider>,
  );
  return save;
};

describe('SoundsPage', () => {
  it('marca los sonidos guardados y no deja guardar sin cambios', () => {
    renderPage();
    const songs = screen.getByRole('list', { name: 'Canciones' });
    expect(
      within(songs).getByRole('button', { name: /Thunderstruck/, pressed: true }),
    ).toBeInTheDocument();
    const messages = screen.getByRole('list', { name: 'Sonidos de mensaje' });
    expect(
      within(messages).getByRole('button', { name: /Pikmin/, pressed: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar sonidos' })).toBeDisabled();
  });

  it('elegir otra canción la hace sonar y se guarda con su inicio', async () => {
    const save = renderPage();
    await userEvent.click(screen.getByRole('button', { name: /^Back In Black/ }));
    expect(player.preview).toHaveBeenLastCalledWith(
      'call',
      expect.objectContaining({ id: 'back-in-black' }),
      expect.objectContaining({ startSeconds: 0 }),
    );

    const slider = screen.getByRole('slider', { name: 'Inicio del tono de llamada' });
    // fireEvent de un range: userEvent no mueve sliders.
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(slider, { target: { value: '45' } });
    expect(screen.getByText('Suena de 0:45 a 1:15')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Subir de nivel/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar sonidos' }));

    expect(save).toHaveBeenCalledWith({
      call_ringtone: 'back-in-black',
      call_ringtone_start: 45,
      message_sound: 'level-up',
    });
    expect(await screen.findByText(/se guardaron en tu cuenta/)).toBeInTheDocument();
  });

  it('muestra el inicio guardado y avisa si no se pudo guardar', async () => {
    const save = vi.fn(async () => {
      throw new Error('sin red');
    });
    renderPage({ call_ringtone: 'ride', call_ringtone_start: 30, message_sound: 'spin' }, save);
    expect(screen.getByText('Suena de 0:30 a 1:00')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Pikmin/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar sonidos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/sin red|No se pudieron guardar/);
  });
});
