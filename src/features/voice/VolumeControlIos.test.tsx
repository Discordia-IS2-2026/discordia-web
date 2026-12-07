import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type * as VoiceVolume from '../../voice/voiceVolume';

// iPhone/iPad: el navegador no deja cambiar el volumen de un <audio>.
vi.mock('../../voice/voiceVolume', async (importOriginal) => ({
  ...(await importOriginal<typeof VoiceVolume>()),
  canSetMediaVolume: () => false,
}));

const { VolumeControl } = await import('./VolumeControl');

describe('VolumeControl sin volumen por elemento (iOS)', () => {
  it('explica la limitación en vez de mostrar un slider que no hace nada', async () => {
    render(<VolumeControl name="Beto" onChange={vi.fn()} volume={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'Volumen de Beto: 100%' }));

    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Volumen de Beto' })).toHaveTextContent(
      'En iPhone y iPad el navegador no permite cambiar el volumen de cada persona',
    );
  });
});
