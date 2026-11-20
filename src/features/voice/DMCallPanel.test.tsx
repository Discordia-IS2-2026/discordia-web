import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { DMCallPanel } from './DMCallPanel';

const voice = vi.hoisted(() => ({ value: {} as Partial<VoiceContextValue> }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));

const peer = { id: 'beto', name: 'Beto', avatarUrl: null };
const person = (identity: string, name: string, isLocal: boolean) => ({
  identity,
  name,
  avatarUrl: null,
  isLocal,
  camera: null,
});

const inCall = (
  phase: 'ringing' | 'active',
  over: Partial<VoiceContextValue> = {},
): Partial<VoiceContextValue> => ({
  status: 'connected',
  activeCall: { id: 'call-1', conversationId: 'conv-1', peer, role: 'caller', phase },
  callParticipants: [person('yo', 'Franco', true), person('beto', 'Beto', false)],
  liveMuted: {},
  speaking: {},
  locallyMuted: {},
  error: null,
  callNotice: null,
  micError: null,
  cameraError: null,
  screenError: null,
  canShareScreen: false,
  isMuted: false,
  isCameraOn: false,
  isSharingScreen: false,
  isRoomOpen: false,
  leave: vi.fn().mockResolvedValue(undefined),
  toggleMute: vi.fn().mockResolvedValue(undefined),
  toggleCamera: vi.fn().mockResolvedValue(undefined),
  toggleScreenShare: vi.fn().mockResolvedValue(undefined),
  toggleLocalMute: vi.fn(),
  localVolumes: {},
  setLocalVolume: vi.fn(),
  openRoom: vi.fn(),
  dismissError: vi.fn(),
  dismissCallNotice: vi.fn(),
  ...over,
});

beforeEach(() => {
  voice.value = inCall('active');
});
afterEach(() => vi.clearAllMocks());

describe('DMCallPanel: la llamada dentro del chat con la otra persona', () => {
  it('sin llamada ni avisos no muestra nada', () => {
    voice.value = { activeCall: null, error: null, callNotice: null };
    const { container } = render(<DMCallPanel conversationId="conv-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('con la llamada en curso muestra a los dos en el chat y dice "Llamada en curso"', () => {
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByRole('region', { name: 'Llamada con la otra persona' })).toBeInTheDocument();
    expect(screen.getByText('Llamada en curso')).toBeInTheDocument();
    expect(screen.getByText('Beto')).toBeInTheDocument();
    expect(screen.getByText('Tú')).toBeInTheDocument();
  });

  it('mientras suena dice "Llamando…", muestra al otro aunque todavía no entró y deja cancelar', async () => {
    const user = userEvent.setup();
    voice.value = inCall('ringing', { callParticipants: [person('yo', 'Franco', true)] });
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByText('Llamando…')).toBeInTheDocument();
    expect(screen.getByText('Beto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar llamada' }));
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('el destinatario ve "Colgar" y no "Cancelar"', () => {
    voice.value = inCall('ringing', {
      activeCall: {
        id: 'call-1',
        conversationId: 'conv-1',
        peer,
        role: 'callee',
        phase: 'ringing',
      },
    });
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByRole('button', { name: 'Colgar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar llamada' })).not.toBeInTheDocument();
  });

  it('colgar termina la llamada (CA4)', async () => {
    const user = userEvent.setup();
    render(<DMCallPanel conversationId="conv-1" />);
    await user.click(screen.getByRole('button', { name: 'Colgar' }));
    expect(voice.value.leave).toHaveBeenCalledTimes(1);
  });

  it('el micrófono, la cámara y ampliar usan las acciones de la llamada', async () => {
    const user = userEvent.setup();
    render(<DMCallPanel conversationId="conv-1" />);
    await user.click(screen.getByRole('button', { name: 'Silenciar micrófono' }));
    expect(voice.value.toggleMute).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Encender cámara' }));
    expect(voice.value.toggleCamera).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ampliar la llamada' }));
    expect(voice.value.openRoom).toHaveBeenCalled();
  });

  it('compartir pantalla solo se ofrece si el navegador puede', () => {
    const { rerender } = render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.queryByRole('button', { name: 'Compartir pantalla' })).not.toBeInTheDocument();
    voice.value = inCall('active', { canShareScreen: true });
    rerender(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByRole('button', { name: 'Compartir pantalla' })).toBeInTheDocument();
  });

  it('marca a quien habla, pero nunca a alguien con el micrófono silenciado', () => {
    voice.value = inCall('active', { speaking: { beto: true, yo: true }, liveMuted: { yo: true } });
    const { container } = render(<DMCallPanel conversationId="conv-1" />);
    const speaking = container.querySelectorAll('[data-speaking="true"]');
    expect(speaking).toHaveLength(1);
    expect(speaking[0]).toHaveTextContent('Beto');
  });

  it('silenciar localmente al otro y revertirlo (CA1 y CA2); a uno mismo no se ofrece', async () => {
    const user = userEvent.setup();
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.queryByRole('button', { name: /Silenciar a Franco/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Silenciar a Beto (solo para ti)' }));
    expect(voice.value.toggleLocalMute).toHaveBeenCalledWith('beto');
  });

  it('un silenciado local se ve marcado y el botón lo reactiva', async () => {
    const user = userEvent.setup();
    voice.value = inCall('active', { locallyMuted: { beto: true } });
    render(<DMCallPanel conversationId="conv-1" />);
    const button = screen.getByRole('button', { name: 'Dejar de silenciar a Beto' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await user.click(button);
    expect(voice.value.toggleLocalMute).toHaveBeenCalledWith('beto');
  });

  it('si la llamada es de otra conversación no muestra la sala en este chat', () => {
    const { container } = render(<DMCallPanel conversationId="otra-conversacion" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('muestra el aviso de fin de llamada y se puede cerrar', async () => {
    const user = userEvent.setup();
    voice.value = {
      activeCall: null,
      error: null,
      callNotice: 'Beto rechazó la llamada.',
      dismissCallNotice: vi.fn(),
    };
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Beto rechazó la llamada.');
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso de llamada' }));
    expect(voice.value.dismissCallNotice).toHaveBeenCalled();
  });

  it('muestra el error al iniciar (por ejemplo, ocupado) en este chat y se puede cerrar', async () => {
    const user = userEvent.setup();
    voice.value = {
      activeCall: null,
      error: 'Beto ya está en otra llamada.',
      callNotice: null,
      dismissError: vi.fn(),
    };
    render(<DMCallPanel conversationId="conv-1" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Beto ya está en otra llamada.');
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso de error' }));
    expect(voice.value.dismissError).toHaveBeenCalled();
  });
});
