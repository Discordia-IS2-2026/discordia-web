import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { IncomingCallDialog } from './IncomingCallDialog';
import { VoiceStatusBar } from './VoiceStatusBar';

const voice = vi.hoisted(() => ({ value: {} as Partial<VoiceContextValue> }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));
vi.mock('../../state/ServerDirectoryContext', () => ({ useServerName: () => null }));
const ringtone = vi.hoisted(() => ({ stop: vi.fn(), start: vi.fn() }));
vi.mock('../../sounds/soundPlayer', () => ({
  playRingtone: (sound: { id: string }, startSeconds: number) => {
    ringtone.start(sound.id, startSeconds);
    return ringtone.stop;
  },
}));

function Where() {
  return <output aria-label="ruta">{useLocation().pathname}</output>;
}
const inRouter = (ui: ReactElement) => (
  <MemoryRouter initialEntries={['/servers/s1']}>
    {ui}
    <Where />
  </MemoryRouter>
);

const incoming = {
  id: 'call-9',
  conversationId: 'conv-9',
  caller: { id: 'beto', name: 'Beto', avatarUrl: null },
  expiresAt: '2026-11-06T12:00:30Z',
};

beforeEach(() => {
  voice.value = {
    incomingCall: incoming,
    acceptCall: vi.fn().mockResolvedValue(undefined),
    rejectCall: vi.fn().mockResolvedValue(undefined),
  };
});
afterEach(() => vi.clearAllMocks());

describe('IncomingCallDialog (CA1)', () => {
  it('muestra quién llama y suena', () => {
    render(inRouter(<IncomingCallDialog />));
    expect(
      screen.getByRole('alertdialog', { name: /Llamada entrante de Beto/ }),
    ).toBeInTheDocument();
    expect(ringtone.start).toHaveBeenCalledTimes(1);
    // Sin preferencias guardadas suena el predeterminado desde el principio.
    expect(ringtone.start).toHaveBeenCalledWith('thunderstruck', 0);
  });

  it('Atender y Rechazar llaman a las acciones del contexto', async () => {
    const user = userEvent.setup();
    render(inRouter(<IncomingCallDialog />));
    await user.click(screen.getByRole('button', { name: /Atender la llamada de Beto/ }));
    expect(voice.value.acceptCall).toHaveBeenCalled();
    expect(screen.getByLabelText('ruta')).toHaveTextContent('/messages/conv-9');
    await user.click(screen.getByRole('button', { name: /Rechazar la llamada de Beto/ }));
    expect(voice.value.rejectCall).toHaveBeenCalled();
  });

  it('sin llamada entrante no muestra nada ni suena; al cerrarse deja de sonar', () => {
    voice.value = { incomingCall: null };
    const { container } = render(
      <MemoryRouter>
        <IncomingCallDialog />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
    expect(ringtone.start).not.toHaveBeenCalled();
  });

  it('deja de sonar al desmontarse', () => {
    const { unmount } = render(inRouter(<IncomingCallDialog />));
    unmount();
    expect(ringtone.stop).toHaveBeenCalled();
  });
});

describe('Barra de voz en una llamada privada', () => {
  const callState = (phase: 'ringing' | 'active', role: 'caller' | 'callee' = 'caller') => ({
    status: 'connected' as const,
    activeChannel: { id: 'call-1', name: 'Beto', serverId: null, callId: 'call-1' },
    activeCall: {
      id: 'call-1',
      conversationId: 'conv-1',
      peer: { id: 'beto', name: 'Beto', avatarUrl: null },
      role,
      phase,
    },
    error: null,
    callNotice: null,
    micError: null,
    cameraError: null,
    screenError: null,
    canShareScreen: false,
    isMuted: false,
    isCameraOn: false,
    isSharingScreen: false,
    leave: vi.fn().mockResolvedValue(undefined),
    openRoom: vi.fn(),
  });

  it('mientras suena dice "Llamando…" y el botón cancela', async () => {
    voice.value = callState('ringing');
    render(<VoiceStatusBar />);
    expect(screen.getByText('Llamando…')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar llamada' }));
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('cuando atienden dice "Llamada en curso" y el botón cuelga (CA4)', async () => {
    voice.value = callState('active');
    render(<VoiceStatusBar />);
    expect(screen.getByText('Llamada en curso')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Colgar' }));
    expect(voice.value.leave).toHaveBeenCalled();
  });

  it('muestra el aviso de fin de llamada aunque ya no haya conexión, y se puede cerrar', async () => {
    voice.value = {
      status: 'idle',
      activeChannel: null,
      activeCall: null,
      error: null,
      callNotice: 'Beto rechazó la llamada.',
      dismissCallNotice: vi.fn(),
    };
    render(<VoiceStatusBar />);
    expect(screen.getByRole('status')).toHaveTextContent('Beto rechazó la llamada.');
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar aviso de llamada' }));
    expect(voice.value.dismissCallNotice).toHaveBeenCalled();
  });
});
