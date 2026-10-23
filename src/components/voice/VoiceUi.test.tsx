import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { VoiceBar } from './VoiceBar';
import { VoiceParticipantList } from './VoiceParticipantList';

const voice = vi.hoisted(() => ({ value: {} as VoiceContextValue }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));

const base = (over: Partial<VoiceContextValue> = {}): VoiceContextValue => ({
  status: 'idle',
  activeChannel: null,
  isMuted: false,
  liveMuted: {},
  speaking: {},
  error: null,
  micError: null,
  join: vi.fn(),
  leave: vi.fn().mockResolvedValue(undefined),
  toggleMute: vi.fn().mockResolvedValue(undefined),
  dismissError: vi.fn(),
  ...over,
});

describe('VoiceBar', () => {
  it('no se muestra si no hay conexión ni errores', () => {
    voice.value = base();
    const { container } = render(<VoiceBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it('conectado: muestra el canal y permite silenciar y salir', async () => {
    voice.value = base({ status: 'connected', activeChannel: { id: 'c', name: 'General', serverId: 's' } });
    render(<VoiceBar />);

    expect(screen.getByText('Voz conectada')).toBeInTheDocument();
    expect(screen.getByText('General')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /silenciar micrófono/i }));
    expect(voice.value.toggleMute).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /salir del canal de voz/i }));
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('silenciado: el botón lo indica con aria-pressed y ofrece reactivar', () => {
    voice.value = base({ status: 'connected', isMuted: true, activeChannel: { id: 'c', name: 'General', serverId: 's' } });
    render(<VoiceBar />);
    expect(screen.getByRole('button', { name: /activar micrófono/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('los botones son íconos (micrófono y teléfono), sin texto visible', () => {
    voice.value = base({ status: 'connected', activeChannel: { id: 'c', name: 'General', serverId: 's' } });
    render(<VoiceBar />);
    const mic = screen.getByRole('button', { name: /silenciar micrófono/i });
    const hangUp = screen.getByRole('button', { name: /salir del canal de voz/i });
    expect(mic.querySelector('svg')).not.toBeNull();
    expect(hangUp.querySelector('svg')).not.toBeNull();
    expect(mic).toHaveTextContent('');
    expect(hangUp).toHaveTextContent('');
    // sin tachar: arco y pie (el cuerpo es un rect)
    expect(mic.querySelectorAll('path')).toHaveLength(2);
  });

  it('silenciado: el ícono del micrófono aparece tachado', () => {
    voice.value = base({ status: 'connected', isMuted: true, activeChannel: { id: 'c', name: 'General', serverId: 's' } });
    render(<VoiceBar />);
    const mic = screen.getByRole('button', { name: /activar micrófono/i });
    expect(mic.querySelectorAll('path')).toHaveLength(3); // + la línea diagonal
  });

  it('conectando: el botón de mute está deshabilitado', () => {
    voice.value = base({ status: 'connecting', activeChannel: { id: 'c', name: 'General', serverId: 's' } });
    render(<VoiceBar />);
    expect(screen.getByText('Conectando…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /silenciar micrófono/i })).toBeDisabled();
  });

  it('muestra el error (ej. sin permiso) en un alert y se puede cerrar', async () => {
    voice.value = base({ error: 'No tenés permiso para conectarte a este canal de voz.' });
    render(<VoiceBar />);

    expect(screen.getByRole('alert')).toHaveTextContent('No tenés permiso');
    await userEvent.click(screen.getByRole('button', { name: /cerrar aviso/i }));
    expect(voice.value.dismissError).toHaveBeenCalled();
  });

  it('avisa si el micrófono no está disponible (entró como oyente)', () => {
    voice.value = base({ status: 'connected', micError: 'No pudimos usar tu micrófono.', activeChannel: { id: 'c', name: 'G', serverId: 's' } });
    render(<VoiceBar />);
    expect(screen.getByRole('status')).toHaveTextContent('No pudimos usar tu micrófono.');
  });
});

describe('VoiceParticipantList (SCRUM-24 CA1)', () => {
  const people = [
    { userId: 'a', name: 'Ana', avatarUrl: null, muted: false, joinedAt: '' },
    { userId: 'b', name: 'Beto', avatarUrl: 'http://x/b.png', muted: true, joinedAt: '' },
  ];

  it('lista nombres, con inicial si no hay avatar', () => {
    render(<VoiceParticipantList participants={people} />);
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('Beto')).toBeInTheDocument();
  });

  it('sin datos en vivo NO marca a nadie como silenciado (el snapshot está desactualizado)', () => {
    // Beto viene con muted: true en el snapshot, pero es un dato viejo: no se muestra.
    render(<VoiceParticipantList participants={people} />);
    expect(screen.queryByRole('img', { name: /silenciado/i })).not.toBeInTheDocument();
  });

  it('con datos en vivo marca como silenciado solo a quien lo está', () => {
    render(<VoiceParticipantList liveMuted={{ a: true, b: false }} participants={people} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toContainElement(screen.getAllByRole('img', { name: /silenciado/i })[0]);
    expect(screen.getAllByRole('img', { name: /silenciado/i })).toHaveLength(1);
  });

  it('enciende el aro verde de quien está hablando', () => {
    render(<VoiceParticipantList speaking={{ b: true }} participants={people} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).not.toHaveAttribute('data-speaking');
    expect(items[1]).toHaveAttribute('data-speaking', 'true');
    expect(items[1]).toHaveClass('voice-participant-speaking');
  });

  it('quien está silenciado no se muestra como hablando', () => {
    render(
      <VoiceParticipantList liveMuted={{ b: true }} speaking={{ b: true }} participants={people} />,
    );
    expect(screen.getAllByRole('listitem')[1]).not.toHaveAttribute('data-speaking');
  });

  it('sin participantes no renderiza nada', () => {
    const { container } = render(<VoiceParticipantList participants={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
