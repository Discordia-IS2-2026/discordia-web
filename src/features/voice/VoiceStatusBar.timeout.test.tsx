import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memberTimeoutLabel, myTimeoutNotice } from '@discordia/core';
import type * as Core from '@discordia/core';

import type { VoiceContextValue } from '../../voice/VoiceContext';
import { VoiceStatusBar } from './VoiceStatusBar';

const voice = vi.hoisted(() => ({ value: {} as VoiceContextValue }));
const timeout = vi.hoisted(() => ({ until: null as string | null, servers: [] as unknown[] }));
vi.mock('../../voice/useVoice', () => ({ useVoice: () => voice.value }));
vi.mock('../../state/ServerDirectoryContext', () => ({ useServerName: () => 'Discordia' }));
vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof Core>();
  return {
    ...actual,
    useMyMemberTimeout: (serverId: string | undefined) => {
      timeout.servers.push(serverId);
      return {
        timedOutUntil: timeout.until,
        isTimedOut: Boolean(timeout.until),
        isLoading: false,
        error: null,
        reload: vi.fn(),
      };
    },
  };
});

const base = (over: Partial<VoiceContextValue> = {}): VoiceContextValue => ({
  status: 'idle',
  activeChannel: null,
  isRoomOpen: false,
  openRoom: vi.fn(),
  closeRoom: vi.fn(),
  isMuted: false,
  liveMuted: {},
  speaking: {},
  error: null,
  micError: null,
  canPublish: true,
  canShareScreen: true,
  isSharingScreen: false,
  screenShares: [],
  liveStreaming: {},
  screenError: null,
  closedScreenShares: {},
  screenFocus: null,
  isCameraOn: false,
  cameraShares: [],
  cameraError: null,
  callParticipants: [],
  join: vi.fn(),
  leave: vi.fn().mockResolvedValue(undefined),
  toggleMute: vi.fn().mockResolvedValue(undefined),
  toggleCamera: vi.fn().mockResolvedValue(undefined),
  toggleScreenShare: vi.fn().mockResolvedValue(undefined),
  closeScreenShare: vi.fn(),
  watchScreenShare: vi.fn(),
  dismissError: vi.fn(),
  activeCall: null,
  incomingCall: null,
  callNotice: null,
  startCall: vi.fn().mockResolvedValue(undefined),
  acceptCall: vi.fn().mockResolvedValue(undefined),
  rejectCall: vi.fn().mockResolvedValue(undefined),
  dismissCallNotice: vi.fn(),
  locallyMuted: {},
  toggleLocalMute: vi.fn(),
  localVolumes: {},
  setLocalVolume: vi.fn(),
  ...over,
});

const channel = { id: 'voz', name: 'General', serverId: 's1' };
const UNTIL = new Date(Date.now() + 10 * 60_000).toISOString();
const controls = () =>
  ['Activar micrófono', 'Encender cámara', 'Compartir pantalla'].map((name) =>
    screen.getByRole('button', { name }),
  );

beforeEach(() => {
  timeout.until = null;
  timeout.servers = [];
});

describe('VoiceStatusBar con aislamiento temporal', () => {
  it('sin poder publicar: micrófono, cámara y pantalla deshabilitados con "Aislado hasta …"', () => {
    timeout.until = UNTIL;
    voice.value = base({
      status: 'connected',
      activeChannel: channel,
      isMuted: true,
      canPublish: false,
    });
    render(<VoiceStatusBar />);
    for (const control of controls()) {
      expect(control).toBeDisabled();
      expect(control).toHaveAttribute('title', memberTimeoutLabel(UNTIL));
    }
    expect(screen.getByText(myTimeoutNotice(UNTIL))).toBeInTheDocument();
    expect(timeout.servers).toContain('s1');
    // Salir del canal sigue disponible.
    expect(screen.getByRole('button', { name: 'Salir del canal de voz' })).toBeEnabled();
  });

  it('con el permiso devuelto se rehabilitan los botones sin tocar el micrófono', () => {
    timeout.until = UNTIL;
    voice.value = base({
      status: 'connected',
      activeChannel: channel,
      isMuted: true,
      canPublish: false,
    });
    const { rerender } = render(<VoiceStatusBar />);
    expect(controls()[0]).toBeDisabled();

    timeout.until = null;
    voice.value = { ...voice.value, canPublish: true };
    rerender(<VoiceStatusBar />);
    for (const control of controls()) expect(control).toBeEnabled();
    expect(screen.queryByText(/Estás aislado/)).toBeNull();
    // Sigue silenciado: recuperar el permiso no prende el micrófono.
    expect(controls()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(voice.value.toggleMute).not.toHaveBeenCalled();
  });

  it('sin el "hasta" todavía (revocado en vivo) muestra un cartel genérico', () => {
    voice.value = base({
      status: 'connected',
      activeChannel: channel,
      isMuted: true,
      canPublish: false,
    });
    render(<VoiceStatusBar />);
    expect(
      screen.getByText('Estás aislado temporalmente. No podés hablar por voz.'),
    ).toBeInTheDocument();
    expect(controls()[0]).toHaveAttribute('title', 'Aislado temporalmente');
  });
});
