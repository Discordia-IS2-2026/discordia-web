import { act, render, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@discordia/core';
import type * as CoreNamespace from '@discordia/core';

import { VoiceProvider } from './VoiceProvider';
import { useVoice } from './useVoice';

// ---- livekit-client simulado: una Room con eventos, microfono y pantalla controlables ----
const lk = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const instances: FakeRoom[] = [];
  // Comportamientos que cada test activa para simular fallos del SFU o del navegador.
  const behavior = {
    connectFails: false,
    micFails: false,
    screenFails: null as Error | null,
    cameraFails: null as Error | null,
    /** Lo que trae el token al conectar (false = aislado temporalmente). */
    canPublish: true,
  };
  /** Pista de video falsa: alcanza con attach/detach. */
  const videoTrack = (id: string) => ({ id, attach: vi.fn(), detach: vi.fn(() => []) });
  type FakeVideoTrack = ReturnType<typeof videoTrack>;
  /**
   * Participante remoto. `screen`/`camera`: undefined = no publica; null = publica pero
   * todavia no me suscribi; una pista = la estoy recibiendo.
   */
  const remote = (identity: string, over: { isMicrophoneEnabled?: boolean } = {}) => {
    const participant = {
      identity,
      name: `Nombre ${identity}`,
      isMicrophoneEnabled: over.isMicrophoneEnabled ?? true,
      metadata: undefined as string | undefined,
      screen: undefined as FakeVideoTrack | null | undefined,
      camera: undefined as FakeVideoTrack | null | undefined,
      // Como LiveKit: una camara apagada queda publicada pero muteada.
      cameraMuted: false,
      getTrackPublication(source: string) {
        if (source === 'screen_share' && participant.screen !== undefined) {
          return { videoTrack: participant.screen ?? undefined };
        }
        if (source === 'camera' && participant.camera !== undefined) {
          return { videoTrack: participant.camera ?? undefined, isMuted: participant.cameraMuted };
        }
        return undefined;
      },
    };
    return participant;
  };

  class FakeRoom {
    handlers = new Map<string, Handler[]>();
    micEnabled = false;
    connect = vi.fn(async () => {
      if (behavior.connectFails) throw new Error('sfu down');
    });
    disconnect = vi.fn(async () => undefined);
    startAudio = vi.fn(async () => undefined);
    remoteParticipants = new Map<string, ReturnType<typeof remote>>();
    screen: FakeVideoTrack | null = null;
    camera: FakeVideoTrack | null = null;
    cameraMuted = false;
    localParticipant = {
      identity: 'me',
      name: 'Yo',
      metadata: undefined as string | undefined,
      // Permisos del token (o los que voice cambie en vivo con updateParticipant).
      permissions: { canPublish: behavior.canPublish } as { canPublish?: boolean } | undefined,
      get isMicrophoneEnabled() {
        return fake.micEnabled;
      },
      get isScreenShareEnabled() {
        return fake.screen !== null;
      },
      get isCameraEnabled() {
        return fake.camera !== null && !fake.cameraMuted;
      },
      setCameraEnabled: vi.fn(async (enabled: boolean) => {
        if (behavior.cameraFails) throw behavior.cameraFails;
        if (enabled) fake.camera = videoTrack('mi-camara');
        fake.cameraMuted = !enabled;
      }),
      setMicrophoneEnabled: vi.fn(async (enabled: boolean) => {
        if (behavior.micFails) throw new Error('NotAllowedError');
        fake.micEnabled = enabled;
      }),
      setScreenShareEnabled: vi.fn(async (enabled: boolean) => {
        if (behavior.screenFails) throw behavior.screenFails;
        fake.screen = enabled ? videoTrack('mi-pantalla') : null;
      }),
      getTrackPublication: (source: string) => {
        if (source === 'screen_share' && fake.screen) return { videoTrack: fake.screen };
        if (source === 'camera' && fake.camera)
          return { videoTrack: fake.camera, isMuted: fake.cameraMuted };
        return undefined;
      },
    };
    constructor() {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      fake = this;
      instances.push(this);
    }
    on(event: string, handler: Handler) {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
      return this;
    }
    emit(event: string, ...args: unknown[]) {
      (this.handlers.get(event) ?? []).forEach((handler) => handler(...args));
    }
  }
  let fake: FakeRoom;
  return { FakeRoom, instances, behavior, remote, videoTrack };
});

vi.mock('livekit-client', () => ({
  Room: lk.FakeRoom,
  RoomEvent: {
    TrackSubscribed: 'trackSubscribed',
    TrackUnsubscribed: 'trackUnsubscribed',
    TrackMuted: 'trackMuted',
    TrackUnmuted: 'trackUnmuted',
    TrackPublished: 'trackPublished',
    TrackUnpublished: 'trackUnpublished',
    LocalTrackPublished: 'localTrackPublished',
    LocalTrackUnpublished: 'localTrackUnpublished',
    ActiveSpeakersChanged: 'activeSpeakersChanged',
    ParticipantConnected: 'participantConnected',
    ParticipantDisconnected: 'participantDisconnected',
    Disconnected: 'disconnected',
    ParticipantPermissionsChanged: 'participantPermissionsChanged',
  },
  DisconnectReason: { CLIENT_INITIATED: 1, PARTICIPANT_REMOVED: 4 },
  Track: { Kind: { Audio: 'audio', Video: 'video' } },
}));

const voiceApi = vi.hoisted(() => ({ join: vi.fn(), leave: vi.fn() }));
const callsApi = vi.hoisted(() => ({
  start: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  end: vi.fn(),
  access: vi.fn(),
  current: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null }));
// Señales de llamada simuladas: el test las dispara a mano (el socket real no se abre).
const signals = vi.hoisted(() => ({
  handlers: {} as {
    onIncoming?: (event: unknown) => void;
    onAccepted?: (event: unknown) => void;
    onEnded?: (event: unknown) => void;
    onConnected?: () => void;
  },
}));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return {
    ...actual,
    voiceApi,
    callsApi,
    useAuth: () => ({ user: auth.user }),
    useCallSignals: (handlers: typeof signals.handlers) => {
      signals.handlers = handlers;
    },
  };
});

const access = (room: string) => ({
  url: 'ws://sfu',
  token: `token-${room}`,
  room,
  identity: 'me',
  expiresInSeconds: 300,
  channel: { id: room, serverId: 's1' },
});
const callAccess = {
  url: 'ws://sfu',
  token: 'token-call',
  room: 'dm:call-1',
  identity: 'me',
  expiresInSeconds: 300,
};
const call = (status: 'ringing' | 'active' | 'ended') => ({
  id: 'call-1',
  conversationId: 'conv-1',
  callerId: 'me',
  calleeId: 'beto',
  status,
  createdAt: '2026-11-06T12:00:00Z',
  expiresAt: '2026-11-06T12:00:30Z',
  answeredAt: null,
  endedAt: null,
  endReason: null,
  endedBy: null,
  caller: { name: 'Yo', avatarUrl: null },
});
const BETO = { id: 'beto', name: 'Beto', avatarUrl: null };
const incomingEvent = (over: Record<string, unknown> = {}) => ({
  eventId: 'e1',
  occurredAt: '2026-11-06T12:00:00Z',
  callId: 'call-9',
  conversationId: 'conv-9',
  callerId: 'beto',
  calleeId: 'me',
  caller: { name: 'Beto', avatarUrl: null },
  expiresAt: new Date(Date.now() + 30_000).toISOString(),
  ...over,
});
const endedEvent = (over: Record<string, unknown> = {}) => ({
  eventId: 'e2',
  occurredAt: '2026-11-06T12:00:10Z',
  callId: 'call-1',
  conversationId: 'conv-1',
  callerId: 'me',
  calleeId: 'beto',
  reason: 'hangup',
  endedBy: 'beto',
  endedAt: '2026-11-06T12:00:10Z',
  ...over,
});
const A = { id: 'canal-a', name: 'General', serverId: 's1' };
const B = { id: 'canal-b', name: 'Musica', serverId: 's1' };

const wrapper = ({ children }: PropsWithChildren) => <VoiceProvider>{children}</VoiceProvider>;
const setup = () => renderHook(() => useVoice(), { wrapper });

beforeEach(() => {
  lk.instances.length = 0;
  lk.behavior.connectFails = false;
  lk.behavior.micFails = false;
  lk.behavior.screenFails = null;
  lk.behavior.cameraFails = null;
  lk.behavior.canPublish = true;
  auth.user = { id: 'me' };
  voiceApi.join.mockImplementation(async (id: string) => access(id));
  voiceApi.leave.mockResolvedValue(undefined);
  callsApi.start.mockImplementation(async () => ({ call: call('ringing'), access: callAccess }));
  callsApi.accept.mockImplementation(async () => ({ call: call('active'), access: callAccess }));
  callsApi.reject.mockResolvedValue({ call: call('ended') });
  callsApi.end.mockResolvedValue({ call: call('ended') });
  callsApi.current.mockResolvedValue({ call: null });
  signals.handlers = {};
});
afterEach(() => vi.clearAllMocks());

describe('VoiceProvider — unirse (SCRUM-21)', () => {
  it('CA1: pide permiso, conecta al SFU con url+token, activa el micrófono y queda conectado', async () => {
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(voiceApi.join).toHaveBeenCalledWith('canal-a');
    expect(lk.instances[0].connect).toHaveBeenCalledWith('ws://sfu', 'token-canal-a');
    expect(lk.instances[0].startAudio).toHaveBeenCalled();
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toEqual(A);
    expect(result.current.isMuted).toBe(false);
  });

  it('CA2: sin permiso (403) NO abre ninguna conexión y muestra el motivo', async () => {
    voiceApi.join.mockRejectedValue(
      new ApiError('No tienes permiso para conectarte a este canal de voz', 403, null),
    );
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(lk.instances).toHaveLength(0);
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBe('No tienes permiso para conectarte a este canal de voz.');
  });

  it('si el SFU no responde al conectar: limpia todo y avisa (no queda "conectando" para siempre)', async () => {
    lk.behavior.connectFails = true;
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(result.current.status).toBe('idle');
    expect(result.current.activeChannel).toBeNull();
    expect(result.current.error).toBeTruthy();
  });

  it('si falla la conexión con el SFU: mensaje específico y se registra el error real con su paso', async () => {
    lk.behavior.connectFails = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(result.current.error).toMatch(/servidor de audio/i);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('paso: sfu'), expect.any(Error));
    log.mockRestore();
  });

  it('si falla el pedido de permiso (503 del servicio) se registra con paso "permiso"', async () => {
    voiceApi.join.mockRejectedValue(new ApiError('no disponible', 503, null));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(lk.instances).toHaveLength(0);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('paso: permiso'),
      expect.any(ApiError),
    );
    log.mockRestore();
  });

  it('micrófono denegado: entra como oyente (silenciado) con un aviso, no se cae', async () => {
    lk.behavior.micFails = true;
    const { result } = setup();

    await act(() => result.current.join(A));

    expect(result.current.status).toBe('connected');
    expect(result.current.isMuted).toBe(true);
    expect(result.current.micError).toMatch(/micrófono/i);
  });

  it('doble click mientras conecta no abre dos conexiones', async () => {
    const { result } = setup();

    await act(async () => {
      await Promise.all([result.current.join(A), result.current.join(A)]);
    });

    expect(voiceApi.join).toHaveBeenCalledTimes(1);
  });

  it('CA3: al unirse a otro canal se desconecta primero del anterior', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const first = lk.instances[0];

    await act(() => result.current.join(B));

    expect(first.disconnect).toHaveBeenCalled();
    expect(lk.instances).toHaveLength(2);
    expect(result.current.activeChannel).toEqual(B);
    expect(result.current.status).toBe('connected');
  });
});

describe('VoiceProvider — salir (SCRUM-22)', () => {
  it('CA1: corta el audio local y avisa al servidor', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));

    await act(() => result.current.leave());

    expect(lk.instances[0].disconnect).toHaveBeenCalled();
    expect(voiceApi.leave).toHaveBeenCalledWith('canal-a');
    expect(result.current.status).toBe('idle');
    expect(result.current.activeChannel).toBeNull();
  });

  it('si el aviso al servidor falla, igual sale (best effort: el webhook limpia la presencia)', async () => {
    voiceApi.leave.mockRejectedValue(new Error('red caída'));
    const { result } = setup();
    await act(() => result.current.join(A));

    await act(() => result.current.leave());

    expect(result.current.status).toBe('idle');
  });

  it('una desconexión NO iniciada por mí (ban, otro dispositivo) vuelve a idle y avisa', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));

    await act(async () => lk.instances[0].emit('disconnected', 4 /* PARTICIPANT_REMOVED */));

    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.error).toMatch(/se cortó/i);
  });

  it('cerrar sesión corta el audio', async () => {
    const view = render(<VoiceProvider>{null}</VoiceProvider>);
    view.unmount();
    // el caso completo (logout con llamada activa) se cubre con el efecto de desmontaje:
    const { result, unmount } = setup();
    await act(() => result.current.join(A));
    unmount();
    expect(lk.instances[0].disconnect).toHaveBeenCalled();
  });
});

describe('VoiceProvider — silenciar (SCRUM-23)', () => {
  it('CA1/CA2: silencia y reactiva el micrófono sin desconectarse', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));

    await act(() => result.current.toggleMute());
    expect(lk.instances[0].localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    expect(result.current.isMuted).toBe(true);
    expect(result.current.status).toBe('connected');
    expect(result.current.liveMuted.me).toBe(true);

    await act(() => result.current.toggleMute());
    expect(lk.instances[0].localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    expect(result.current.isMuted).toBe(false);
  });

  it('refleja en vivo el mute de otros participantes', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];

    room.remoteParticipants.set('beto', lk.remote('beto', { isMicrophoneEnabled: false }));
    await act(async () => room.emit('trackMuted'));

    expect(result.current.liveMuted.beto).toBe(true);
  });

  it('un participante que publica el micrófono DESPUÉS de conectarse deja de verse silenciado', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];

    // Entra sin pista de micrófono todavía: LiveKit lo cuenta como "silenciado".
    const beto = lk.remote('beto', { isMicrophoneEnabled: false });
    room.remoteParticipants.set('beto', beto);
    await act(async () => room.emit('participantConnected'));
    expect(result.current.liveMuted.beto).toBe(true);

    // Publica y se le suscribe la pista: NO hay evento de mute/unmute, solo de publicación.
    beto.isMicrophoneEnabled = true;
    await act(async () => room.emit('trackPublished'));
    expect(result.current.liveMuted.beto).toBe(false);
  });

  it('toggleMute sin conexión no hace nada', async () => {
    const { result } = setup();
    await act(() => result.current.toggleMute());
    expect(result.current.isMuted).toBe(false);
  });
});

describe('VoiceProvider — quién habla (aro verde)', () => {
  it('marca a quien habla según el SFU y lo limpia cuando deja de hablar', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];

    await act(async () => room.emit('activeSpeakersChanged', [{ identity: 'beto' }]));
    expect(result.current.speaking).toEqual({ beto: true });

    await act(async () => room.emit('activeSpeakersChanged', []));
    expect(result.current.speaking).toEqual({});
  });

  it('al salir de la llamada no queda nadie "hablando"', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(async () => lk.instances[0].emit('activeSpeakersChanged', [{ identity: 'beto' }]));
    await act(() => result.current.leave());
    expect(result.current.speaking).toEqual({});
  });
});

describe('VoiceProvider — compartir pantalla', () => {
  it('CA1: publica mi pantalla (con audio) y me la muestra como vista previa', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];

    await act(() => result.current.toggleScreenShare());

    expect(room.localParticipant.setScreenShareEnabled).toHaveBeenCalledWith(true, { audio: true });
    expect(result.current.isSharingScreen).toBe(true);
    expect(result.current.liveStreaming).toEqual({ me: true });
    expect(result.current.screenShares).toEqual([
      expect.objectContaining({ identity: 'me', name: 'Yo', isLocal: true, track: room.screen }),
    ]);
  });

  it('CA2: al dejar de compartir despublica la pantalla y desaparece', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleScreenShare());

    await act(() => result.current.toggleScreenShare());

    expect(lk.instances[0].localParticipant.setScreenShareEnabled).toHaveBeenLastCalledWith(false, {
      audio: true,
    });
    expect(result.current.isSharingScreen).toBe(false);
    expect(result.current.screenShares).toEqual([]);
  });

  it('CA2: dejar de compartir desde el botón del navegador también se refleja', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleScreenShare());
    const room = lk.instances[0];

    // El navegador corta la captura y LiveKit despublica la pista por su cuenta.
    room.screen = null;
    await act(async () => room.emit('localTrackUnpublished'));

    expect(result.current.isSharingScreen).toBe(false);
    expect(result.current.screenShares).toEqual([]);
  });

  it('CA1: ve en vivo la pantalla de otro participante cuando termina la suscripción', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    room.remoteParticipants.set('beto', beto);

    // Publicó, pero todavía no llegó la pista: ya está "en vivo", aún no hay video.
    beto.screen = null;
    await act(async () => room.emit('trackPublished'));
    expect(result.current.liveStreaming).toEqual({ beto: true });
    expect(result.current.screenShares).toEqual([]);

    const track = lk.videoTrack('pantalla-beto');
    beto.screen = track;
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));
    expect(result.current.screenShares).toEqual([
      expect.objectContaining({ identity: 'beto', name: 'Nombre beto', isLocal: false, track }),
    ]);

    // CA2: deja de compartir.
    beto.screen = undefined;
    await act(async () => room.emit('trackUnpublished'));
    expect(result.current.screenShares).toEqual([]);
    expect(result.current.liveStreaming).toEqual({});
  });

  it('la pista de video de una pantalla NO se agrega como <audio> ni se borra del DOM al irse', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const video = document.createElement('video');
    document.body.appendChild(video);
    const track = { kind: 'video', attach: vi.fn(), detach: vi.fn(() => [video]) };

    await act(async () => room.emit('trackSubscribed', track, {}, lk.remote('beto')));
    await act(async () => room.emit('trackUnsubscribed', track, {}, lk.remote('beto')));

    expect(track.attach).not.toHaveBeenCalled();
    expect(document.body.contains(video)).toBe(true);
    video.remove();
  });

  it('cerrar el selector sin elegir nada no muestra error ni corta la llamada', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    lk.behavior.screenFails = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });

    await act(() => result.current.toggleScreenShare());

    expect(result.current.screenError).toBeNull();
    expect(result.current.isSharingScreen).toBe(false);
    expect(result.current.status).toBe('connected');
  });

  it('si el sistema bloquea la captura avisa, y la llamada sigue', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = setup();
    await act(() => result.current.join(A));
    lk.behavior.screenFails = Object.assign(new Error('Permission denied by system'), {
      name: 'NotAllowedError',
    });

    await act(() => result.current.toggleScreenShare());

    expect(result.current.screenError).toMatch(/No pudimos compartir tu pantalla/);
    expect(result.current.status).toBe('connected');
    spy.mockRestore();
  });

  it('al salir de la llamada no queda ninguna pantalla compartida', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleScreenShare());

    await act(() => result.current.leave());

    expect(result.current.isSharingScreen).toBe(false);
    expect(result.current.screenShares).toEqual([]);
    expect(result.current.liveStreaming).toEqual({});
  });

  it('cerrar una pantalla la oculta sin salir; verla de nuevo la reabre y la enfoca', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    beto.screen = lk.videoTrack('pantalla-beto');
    room.remoteParticipants.set('beto', beto);
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));

    act(() => result.current.closeScreenShare('beto'));
    expect(result.current.closedScreenShares).toEqual({ beto: true });
    expect(result.current.screenShares).toHaveLength(1); // la sigo recibiendo
    expect(result.current.status).toBe('connected');

    act(() => result.current.watchScreenShare('beto'));
    expect(result.current.closedScreenShares).toEqual({});
    expect(result.current.screenFocus).toEqual({ identity: 'beto' });
  });

  it('si quien cerré deja de compartir y vuelve, su pantalla se muestra de nuevo', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    beto.screen = lk.videoTrack('pantalla-beto');
    room.remoteParticipants.set('beto', beto);
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));
    act(() => result.current.closeScreenShare('beto'));

    beto.screen = undefined;
    await act(async () => room.emit('trackUnpublished'));

    expect(result.current.closedScreenShares).toEqual({});
  });

  it('toggleScreenShare sin conexión no hace nada', async () => {
    const { result } = setup();
    await act(() => result.current.toggleScreenShare());
    expect(result.current.isSharingScreen).toBe(false);
  });
});

describe('VoiceProvider — camara', () => {
  it('CA1: enciende mi camara y me la muestra como vista previa', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];

    await act(() => result.current.toggleCamera());

    expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
    expect(result.current.isCameraOn).toBe(true);
    expect(result.current.cameraShares).toEqual([
      expect.objectContaining({ identity: 'me', name: 'Yo', isLocal: true, track: room.camera }),
    ]);
  });

  it('CA1: ve en vivo la camara de otro participante cuando termina la suscripción', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    room.remoteParticipants.set('beto', beto);

    // Publicó la camara, pero todavia no llego la pista: aun no hay video.
    beto.camera = null;
    await act(async () => room.emit('trackPublished'));
    expect(result.current.cameraShares).toEqual([]);

    const track = lk.videoTrack('camara-beto');
    beto.camera = track;
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));
    expect(result.current.cameraShares).toEqual([
      expect.objectContaining({ identity: 'beto', name: 'Nombre beto', isLocal: false, track }),
    ]);
  });

  it('CA2: al apagar la camara deja de verse y el audio sigue sin cambios', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    await act(() => result.current.toggleCamera());
    expect(result.current.isMuted).toBe(false);

    await act(() => result.current.toggleCamera());

    expect(room.localParticipant.setCameraEnabled).toHaveBeenLastCalledWith(false);
    expect(result.current.isCameraOn).toBe(false);
    expect(result.current.cameraShares).toEqual([]);
    // Apagar la camara no toca el microfono: sigue abierto y la llamada sigue.
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalledWith(false);
    expect(result.current.isMuted).toBe(false);
    expect(result.current.status).toBe('connected');
  });

  it('CA2: si el otro apaga la camara (queda muteada), desaparece de mi vista', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    beto.camera = lk.videoTrack('camara-beto');
    room.remoteParticipants.set('beto', beto);
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));

    beto.cameraMuted = true;
    await act(async () => room.emit('trackMuted'));

    expect(result.current.cameraShares).toEqual([]);
    expect(result.current.callParticipants).toEqual([
      expect.objectContaining({ identity: 'me', camera: null }),
      expect.objectContaining({ identity: 'beto', camera: null }),
    ]);
  });

  it('CA2: al apagar mi camara se quita de la lista aunque la publicacion quede muteada', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleCamera());
    expect(result.current.cameraShares).toHaveLength(1);

    await act(() => result.current.toggleCamera());

    expect(result.current.cameraShares).toEqual([]);
    expect(result.current.callParticipants).toEqual([
      expect.objectContaining({ identity: 'me', camera: null }),
    ]);
  });

  it('la cuadricula incluye a toda la llamada: con camara encendida o con su avatar', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    beto.metadata = JSON.stringify({ avatarUrl: 'http://x/beto.png' });
    beto.camera = lk.videoTrack('camara-beto');
    const ana = lk.remote('ana');
    room.remoteParticipants.set('beto', beto);
    room.remoteParticipants.set('ana', ana);
    await act(async () => room.emit('participantConnected'));

    expect(result.current.callParticipants).toEqual([
      expect.objectContaining({ identity: 'me', isLocal: true, camera: null }),
      expect.objectContaining({
        identity: 'beto',
        avatarUrl: 'http://x/beto.png',
        camera: expect.any(Object),
      }),
      expect.objectContaining({ identity: 'ana', avatarUrl: null, camera: null }),
    ]);
  });

  it('si el navegador niega la camara avisa, y la llamada sigue', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = setup();
    await act(() => result.current.join(A));
    lk.behavior.cameraFails = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });

    await act(() => result.current.toggleCamera());

    expect(result.current.cameraError).toMatch(/No pudimos usar tu cámara/);
    expect(result.current.isCameraOn).toBe(false);
    expect(result.current.status).toBe('connected');
    spy.mockRestore();
  });

  it('al salir de la llamada no queda ninguna camara', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleCamera());

    await act(() => result.current.leave());

    expect(result.current.isCameraOn).toBe(false);
    expect(result.current.cameraShares).toEqual([]);
  });

  it('toggleCamera sin conexión no hace nada', async () => {
    const { result } = setup();
    await act(() => result.current.toggleCamera());
    expect(result.current.isCameraOn).toBe(false);
  });
});

describe('VoiceProvider — sala de voz', () => {
  it('se abre sola al empezar a compartir pantalla y no se abre si el selector se cancela', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    expect(result.current.isRoomOpen).toBe(false);

    await act(() => result.current.toggleScreenShare());
    expect(result.current.isRoomOpen).toBe(true);

    await act(() => result.current.leave());
    expect(result.current.isRoomOpen).toBe(false);

    lk.behavior.screenFails = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });
    await act(() => result.current.join(A));
    await act(() => result.current.toggleScreenShare());
    expect(result.current.isRoomOpen).toBe(false);
  });

  it('se abre sola al encender la camara', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    expect(result.current.isRoomOpen).toBe(false);

    await act(() => result.current.toggleCamera());

    expect(result.current.isCameraOn).toBe(true);
    expect(result.current.isRoomOpen).toBe(true);
  });

  it('ver una pantalla desde la lista abre la sala', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = lk.remote('beto');
    beto.screen = lk.videoTrack('pantalla-beto');
    room.remoteParticipants.set('beto', beto);
    await act(async () => room.emit('trackSubscribed', { kind: 'video' }, {}, beto));

    act(() => result.current.watchScreenShare('beto'));
    expect(result.current.isRoomOpen).toBe(true);
  });

  it('cerrar la sala no corta la llamada; se puede volver a abrir', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));

    act(() => result.current.openRoom());
    expect(result.current.isRoomOpen).toBe(true);

    act(() => result.current.closeRoom());
    expect(result.current.isRoomOpen).toBe(false);
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toEqual(A);

    act(() => result.current.openRoom());
    expect(result.current.isRoomOpen).toBe(true);
  });
});

describe('useVoice', () => {
  it('lanza un error claro si se usa fuera del proveedor', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useVoice())).toThrow(/VoiceProvider/);
    spy.mockRestore();
  });
});

describe('VoiceProvider — llamada privada: iniciar (CA1)', () => {
  it('pide la llamada, se conecta al audio de la llamada y queda "Llamando…" hasta que atiendan', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));

    expect(callsApi.start).toHaveBeenCalledWith('conv-1');
    expect(lk.instances[0].connect).toHaveBeenCalledWith('ws://sfu', 'token-call');
    expect(result.current.status).toBe('connected');
    expect(result.current.activeCall).toMatchObject({
      id: 'call-1',
      role: 'caller',
      phase: 'ringing',
      peer: BETO,
    });
    expect(result.current.activeChannel).toMatchObject({
      callId: 'call-1',
      name: 'Beto',
      serverId: null,
    });
  });

  it('una videollamada enciende la cámara apenas conecta; una llamada común, no', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO, { video: true }));

    const room = lk.instances[0];
    expect(result.current.status).toBe('connected');
    expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
    expect(room.localParticipant.isCameraEnabled).toBe(true);
  });

  it('una llamada de voz común no enciende la cámara', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));

    expect(lk.instances[0].localParticipant.setCameraEnabled).not.toHaveBeenCalled();
  });

  it('si la cámara de la videollamada falla, avisa y la llamada sigue', async () => {
    const { result } = setup();
    lk.behavior.cameraFails = new Error('NotAllowedError');
    await act(() => result.current.startCall('conv-1', BETO, { video: true }));

    expect(result.current.status).toBe('connected');
    expect(result.current.activeCall).toMatchObject({ id: 'call-1', phase: 'ringing' });
    expect(result.current.cameraError).toMatch(/cámara/);
  });

  it('cuando el otro atiende pasa a "en curso" (CA2)', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () => signals.handlers.onAccepted?.({ callId: 'call-1' }));
    expect(result.current.activeCall?.phase).toBe('active');
  });

  it('si no se puede iniciar (ocupado/bloqueado) no queda nada conectado y se explica', async () => {
    callsApi.start.mockRejectedValue(new ApiError('conflict', 409, { code: 'callee_busy' }));
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    expect(result.current.status).toBe('idle');
    expect(result.current.activeCall).toBeNull();
    expect(result.current.error).toMatch(/otra llamada/i);
    expect(lk.instances).toHaveLength(0);
  });

  it('si falla el SFU despues de crear la llamada, la cancela en el servidor', async () => {
    lk.behavior.connectFails = true;
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    expect(callsApi.end).toHaveBeenCalledWith('call-1');
    expect(result.current.status).toBe('idle');
    expect(result.current.activeCall).toBeNull();
  });

  it('no inicia dos llamadas a la vez', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(() => result.current.startCall('conv-2', BETO));
    expect(callsApi.start).toHaveBeenCalledTimes(1);
  });
});

describe('VoiceProvider — llamada privada: recibir', () => {
  it('CA1: call:incoming muestra la llamada entrante con quien llama', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    expect(result.current.incomingCall).toMatchObject({
      id: 'call-9',
      caller: { id: 'beto', name: 'Beto' },
    });
  });

  it('ignora una llamada entrante dirigida a otro usuario', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent({ calleeId: 'otro' })));
    expect(result.current.incomingCall).toBeNull();
  });

  it('CA2: aceptar conecta al audio y deja la llamada en curso', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(() => result.current.acceptCall());

    expect(callsApi.accept).toHaveBeenCalledWith('call-9');
    expect(lk.instances[0].connect).toHaveBeenCalledWith('ws://sfu', 'token-call');
    expect(result.current.incomingCall).toBeNull();
    expect(result.current.activeCall).toMatchObject({
      role: 'callee',
      phase: 'active',
      peer: { name: 'Beto' },
    });
    expect(result.current.status).toBe('connected');
  });

  it('aceptar estando en un canal de voz lo saca del canal primero', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(() => result.current.acceptCall());
    expect(lk.instances[0].disconnect).toHaveBeenCalled();
    expect(lk.instances).toHaveLength(2);
    expect(result.current.activeCall?.id).toBe('call-1');
  });

  it('CA3: rechazar cierra el aviso y se lo informa al servidor, sin conectar audio', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(() => result.current.rejectCall());

    expect(callsApi.reject).toHaveBeenCalledWith('call-9');
    expect(result.current.incomingCall).toBeNull();
    expect(lk.instances).toHaveLength(0);
  });

  it('si la llamada ya terminó cuando atiendo, avisa y no deja nada conectado', async () => {
    callsApi.accept.mockRejectedValue(new ApiError('conflict', 409, { code: 'call_ended' }));
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(() => result.current.acceptCall());
    expect(result.current.error).toMatch(/ya terminó/i);
    expect(result.current.activeCall).toBeNull();
    expect(result.current.incomingCall).toBeNull();
  });

  it('si quien llama corta antes de que atienda, el aviso desaparece y queda "llamada perdida"', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(async () =>
      signals.handlers.onEnded?.(
        endedEvent({ callId: 'call-9', reason: 'cancelled', endedBy: 'beto' }),
      ),
    );
    expect(result.current.incomingCall).toBeNull();
    expect(result.current.callNotice).toMatch(/perdida de Beto/);
  });

  it('si la atiendo en otro dispositivo, el aviso de este se cierra', async () => {
    const { result } = setup();
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    await act(async () => signals.handlers.onAccepted?.({ callId: 'call-9' }));
    expect(result.current.incomingCall).toBeNull();
  });

  it('al abrir la app (o reconectar) recupera una llamada que sigue sonando', async () => {
    callsApi.current.mockResolvedValue({
      call: {
        ...call('ringing'),
        callerId: 'beto',
        calleeId: 'me',
        caller: { name: 'Beto', avatarUrl: null },
      },
    });
    const { result } = setup();
    await act(async () => signals.handlers.onConnected?.());
    await waitFor(() => expect(result.current.incomingCall?.id).toBe('call-1'));
  });

  it('al recargar la pagina en plena llamada vuelve al audio con un token nuevo', async () => {
    callsApi.current.mockResolvedValue({
      call: { ...call('active'), callerId: 'beto', calleeId: 'me' },
    });
    callsApi.access.mockResolvedValue({ call: call('active'), access: callAccess });
    const { result } = setup();
    await act(async () => signals.handlers.onConnected?.());
    await waitFor(() => expect(result.current.status).toBe('connected'));
    expect(result.current.activeCall?.phase).toBe('active');
  });
});

// Pregunta del corrector: si llamo a alguien que está en un canal de voz de un servidor,
// ¿lo sacan del canal ANTES o DESPUÉS de apretar "Atender"? Respuesta fijada acá: DESPUÉS.
describe('VoiceProvider — llamada privada: quien está en un canal de voz y lo llaman', () => {
  const ringingInChannel = async () => {
    const hook = setup();
    await act(() => hook.result.current.join(A));
    await act(async () => signals.handlers.onIncoming?.(incomingEvent()));
    return hook;
  };

  it('ANTES de Atender: mientras suena sigue conectado a su canal de voz', async () => {
    const { result } = await ringingInChannel();

    expect(result.current.incomingCall).toMatchObject({ id: 'call-9', caller: { name: 'Beto' } });
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toMatchObject({ id: A.id });
    expect(result.current.activeCall).toBeNull();
    // Ni se cortó la conexión al SFU, ni se avisó al servidor, ni se aceptó nada todavía.
    expect(lk.instances).toHaveLength(1);
    expect(lk.instances[0].disconnect).not.toHaveBeenCalled();
    expect(voiceApi.leave).not.toHaveBeenCalled();
    expect(callsApi.accept).not.toHaveBeenCalled();
  });

  it('si rechaza la llamada, sigue en su canal de voz', async () => {
    const { result } = await ringingInChannel();
    await act(() => result.current.rejectCall());

    expect(callsApi.reject).toHaveBeenCalledWith('call-9');
    expect(result.current.incomingCall).toBeNull();
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toMatchObject({ id: A.id });
    expect(lk.instances[0].disconnect).not.toHaveBeenCalled();
  });

  it('si quien llama corta mientras suena, sigue en su canal de voz (llamada perdida)', async () => {
    const { result } = await ringingInChannel();
    await act(async () =>
      signals.handlers.onEnded?.(
        endedEvent({ callId: 'call-9', reason: 'cancelled', endedBy: 'beto' }),
      ),
    );

    expect(result.current.callNotice).toMatch(/perdida de Beto/);
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toMatchObject({ id: A.id });
    expect(lk.instances[0].disconnect).not.toHaveBeenCalled();
  });

  it('DESPUÉS de Atender: el servidor acepta primero y recién ahí sale del canal y entra a la llamada', async () => {
    const { result } = await ringingInChannel();
    await act(() => result.current.acceptCall());

    const [channelRoom, callRoom] = lk.instances;
    expect(callsApi.accept).toHaveBeenCalledWith('call-9');
    expect(channelRoom.disconnect).toHaveBeenCalledTimes(1);
    // Orden: aceptar en el servidor -> salir del canal -> conectar a la llamada.
    const accepted = callsApi.accept.mock.invocationCallOrder[0];
    const left = channelRoom.disconnect.mock.invocationCallOrder[0];
    const joinedCall = callRoom.connect.mock.invocationCallOrder[0];
    expect(accepted).toBeLessThan(left);
    expect(left).toBeLessThan(joinedCall);
    // Y queda solo en la llamada, ya no en el canal.
    expect(result.current.activeChannel).toMatchObject({ serverId: null, name: 'Beto' });
    expect(result.current.activeCall).toMatchObject({ role: 'callee', phase: 'active' });
    expect(result.current.incomingCall).toBeNull();
  });

  it('si al apretar Atender la llamada ya terminó, NO lo saca de su canal', async () => {
    callsApi.accept.mockRejectedValue(new ApiError('conflict', 409, { code: 'call_ended' }));
    const { result } = await ringingInChannel();
    await act(() => result.current.acceptCall());

    expect(result.current.error).toMatch(/ya terminó/i);
    expect(result.current.incomingCall).toBeNull();
    expect(result.current.activeCall).toBeNull();
    expect(result.current.status).toBe('connected');
    expect(result.current.activeChannel).toMatchObject({ id: A.id });
    expect(lk.instances).toHaveLength(1);
    expect(lk.instances[0].disconnect).not.toHaveBeenCalled();
  });
});

describe('VoiceProvider — llamada privada: terminar (CA3/CA4)', () => {
  it('CA3: si el destinatario rechaza, quien llamó se entera y se corta el audio', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () =>
      signals.handlers.onEnded?.(endedEvent({ reason: 'rejected', endedBy: 'beto' })),
    );

    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.callNotice).toMatch(/Beto rechazó/);
    expect(lk.instances[0].disconnect).toHaveBeenCalled();
  });

  it('CA3: si no responde, quien llamó recibe "no respondió"', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () =>
      signals.handlers.onEnded?.(endedEvent({ reason: 'missed', endedBy: null })),
    );
    await waitFor(() => expect(result.current.callNotice).toMatch(/no respondió/));
    expect(result.current.activeCall).toBeNull();
  });

  it('CA4: si el otro cuelga, mi llamada termina y se corta el audio', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () => signals.handlers.onAccepted?.({ callId: 'call-1' }));
    await act(async () => signals.handlers.onEnded?.(endedEvent()));

    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.callNotice).toMatch(/Beto terminó la llamada/);
    expect(result.current.activeChannel).toBeNull();
  });

  it('CA4: si yo cuelgo, corto el audio de inmediato y le aviso al servidor (sin aviso para mí)', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () => signals.handlers.onAccepted?.({ callId: 'call-1' }));
    await act(() => result.current.leave());

    expect(callsApi.end).toHaveBeenCalledWith('call-1');
    expect(voiceApi.leave).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
    await act(async () => signals.handlers.onEnded?.(endedEvent({ endedBy: 'me' })));
    expect(result.current.callNotice).toBeNull();
  });

  it('si la sala se cierra antes de que llegue la señal, igual se informa como fin de llamada (no como error)', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    await act(async () => lk.instances[0].emit('disconnected', 4));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.callNotice).toMatch(/terminó/);
    expect(result.current.error).toBeNull();
  });

  it('si el servidor dice que ya no hay llamada al reconectar, corta lo que quedó colgado', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    callsApi.current.mockResolvedValue({ call: null });
    await act(async () => signals.handlers.onConnected?.());
    await waitFor(() => expect(result.current.status).toBe('idle'));
  });
});

describe('VoiceProvider — silenciar a otro participante localmente', () => {
  const audioTrack = () => {
    const element = document.createElement('audio');
    return {
      element,
      track: { kind: 'audio', attach: vi.fn(() => element), detach: vi.fn(() => [element]) },
    };
  };

  it('CA1: silenciar a alguien apaga SU audio en mi cliente y no toca mi micrófono ni a los demás', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = audioTrack();
    const carla = audioTrack();
    await act(async () => room.emit('trackSubscribed', beto.track, {}, lk.remote('beto')));
    await act(async () => room.emit('trackSubscribed', carla.track, {}, lk.remote('carla')));

    act(() => result.current.toggleLocalMute('beto'));

    expect(beto.element.muted).toBe(true);
    expect(carla.element.muted).toBe(false);
    expect(result.current.locallyMuted).toEqual({ beto: true });
    // Nada de lo que transmito cambia: ni micrófono ni conexión.
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
    expect(result.current.isMuted).toBe(false);
    expect(room.disconnect).not.toHaveBeenCalled();
  });

  it('CA2: revertir restaura su audio', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = audioTrack();
    await act(async () => room.emit('trackSubscribed', beto.track, {}, lk.remote('beto')));

    act(() => result.current.toggleLocalMute('beto'));
    act(() => result.current.toggleLocalMute('beto'));

    expect(beto.element.muted).toBe(false);
    expect(result.current.locallyMuted).toEqual({});
  });

  it('si el silenciado publica audio nuevo (reconexión, sonido de pantalla), nace silenciado', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    await act(async () => room.emit('trackSubscribed', audioTrack().track, {}, lk.remote('beto')));
    act(() => result.current.toggleLocalMute('beto'));

    const later = audioTrack();
    await act(async () => room.emit('trackSubscribed', later.track, {}, lk.remote('beto')));
    expect(later.element.muted).toBe(true);
  });

  it('no se puede silenciar a uno mismo ni sin estar conectado', async () => {
    const { result } = setup();
    act(() => result.current.toggleLocalMute('beto'));
    expect(result.current.locallyMuted).toEqual({});
    await act(() => result.current.join(A));
    act(() => result.current.toggleLocalMute('me'));
    expect(result.current.locallyMuted).toEqual({});
  });

  it('al salir de la llamada se olvida: la próxima vez nadie está silenciado', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    act(() => result.current.toggleLocalMute('beto'));
    await act(() => result.current.leave());
    expect(result.current.locallyMuted).toEqual({});
  });

  it('también funciona dentro de una llamada privada', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    const room = lk.instances[0];
    const beto = audioTrack();
    await act(async () => room.emit('trackSubscribed', beto.track, {}, lk.remote('beto')));
    act(() => result.current.toggleLocalMute('beto'));
    expect(beto.element.muted).toBe(true);
  });
});

describe('VoiceProvider — volumen de salida de cada participante', () => {
  const audioTrack = () => {
    const element = document.createElement('audio');
    return {
      element,
      track: { kind: 'audio', attach: vi.fn(() => element), detach: vi.fn(() => [element]) },
    };
  };
  const KEY = 'discordia:voice-volumes:me';

  afterEach(() => window.localStorage.clear());

  it('bajar a alguien (o al bot) cambia SOLO su audio en mi cliente', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const bot = audioTrack();
    const carla = audioTrack();
    await act(async () => room.emit('trackSubscribed', bot.track, {}, lk.remote('music-bot')));
    await act(async () => room.emit('trackSubscribed', carla.track, {}, lk.remote('carla')));

    act(() => result.current.setLocalVolume('music-bot', 0.3));

    expect(bot.element.volume).toBeCloseTo(0.3);
    expect(carla.element.volume).toBe(1);
    expect(result.current.localVolumes).toEqual({ 'music-bot': 0.3 });
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
  });

  it('el audio nuevo de esa persona (otra canción, reconexión) nace con su volumen', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    act(() => result.current.setLocalVolume('music-bot', 0.5));

    const next = audioTrack();
    await act(async () => room.emit('trackSubscribed', next.track, {}, lk.remote('music-bot')));
    expect(next.element.volume).toBeCloseTo(0.5);
  });

  it('silenciar y reactivar no pierde el volumen elegido', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const room = lk.instances[0];
    const beto = audioTrack();
    await act(async () => room.emit('trackSubscribed', beto.track, {}, lk.remote('beto')));

    act(() => result.current.setLocalVolume('beto', 0.4));
    act(() => result.current.toggleLocalMute('beto'));
    expect(beto.element.muted).toBe(true);
    act(() => result.current.toggleLocalMute('beto'));
    expect(beto.element.muted).toBe(false);
    expect(beto.element.volume).toBeCloseTo(0.4);
  });

  it('se limita a 0–100% y el 100% no se guarda', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    act(() => result.current.setLocalVolume('beto', 7));
    expect(result.current.localVolumes).toEqual({});
    act(() => result.current.setLocalVolume('beto', -1));
    expect(result.current.localVolumes).toEqual({ beto: 0 });
  });

  it('a uno mismo no se le cambia el volumen', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    act(() => result.current.setLocalVolume('me', 0.2));
    expect(result.current.localVolumes).toEqual({});
  });

  it('se recuerda al salir y entre sesiones (por cuenta)', async () => {
    const { result, unmount } = setup();
    await act(() => result.current.join(A));
    act(() => result.current.setLocalVolume('music-bot', 0.25));
    await act(() => result.current.leave());
    expect(result.current.localVolumes).toEqual({ 'music-bot': 0.25 });
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}')).toEqual({ 'music-bot': 0.25 });
    unmount();

    const again = setup();
    expect(again.result.current.localVolumes).toEqual({ 'music-bot': 0.25 });
  });

  it('si el dato guardado está roto, arranca todo al 100%', () => {
    window.localStorage.setItem(KEY, '{no es json');
    const { result } = setup();
    expect(result.current.localVolumes).toEqual({});
  });

  it('también funciona dentro de una llamada privada', async () => {
    const { result } = setup();
    await act(() => result.current.startCall('conv-1', BETO));
    const room = lk.instances[0];
    const beto = audioTrack();
    await act(async () => room.emit('trackSubscribed', beto.track, {}, lk.remote('beto')));
    act(() => result.current.setLocalVolume('beto', 0.6));
    expect(beto.element.volume).toBeCloseTo(0.6);
  });
});

describe('VoiceProvider — aislamiento temporal', () => {
  const UNTIL = '2026-11-14T12:10:00.000Z';
  /** Voice cambia mis permisos en vivo y LiveKit avisa con ParticipantPermissionsChanged. */
  const setPublish = (canPublish: boolean) => {
    const room = lk.instances[0];
    const previous = room.localParticipant.permissions;
    room.localParticipant.permissions = { canPublish };
    act(() => room.emit('participantPermissionsChanged', previous, room.localParticipant));
  };

  it('si join trae timedOutUntil entra como oyente: no pide el micrófono y no deja publicar', async () => {
    voiceApi.join.mockImplementation(async (id: string) => ({
      ...access(id),
      timedOutUntil: UNTIL,
    }));
    lk.behavior.canPublish = false;
    const { result } = setup();
    await act(() => result.current.join(A));

    const local = lk.instances[0].localParticipant;
    expect(result.current.status).toBe('connected');
    expect(result.current.canPublish).toBe(false);
    expect(result.current.isMuted).toBe(true);
    expect(result.current.micError).toBeNull();
    expect(local.setMicrophoneEnabled).not.toHaveBeenCalled();

    await act(() => result.current.toggleMute());
    await act(() => result.current.toggleCamera());
    await act(() => result.current.toggleScreenShare());
    expect(local.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(local.setCameraEnabled).not.toHaveBeenCalled();
    expect(local.setScreenShareEnabled).not.toHaveBeenCalled();
  });

  it('un token sin canPublish (voice anterior sin timedOutUntil) también entra como oyente', async () => {
    lk.behavior.canPublish = false;
    const { result } = setup();
    await act(() => result.current.join(A));
    expect(result.current.canPublish).toBe(false);
    expect(lk.instances[0].localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
  });

  it('CA1 en vivo: al revocarle canPublish queda silenciado y sin cámara ni pantalla', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.toggleCamera());
    expect(result.current.isMuted).toBe(false);
    expect(result.current.isCameraOn).toBe(true);

    // LiveKit ya despublicó las pistas al revocar el permiso.
    lk.instances[0].micEnabled = false;
    lk.instances[0].camera = null;
    setPublish(false);
    expect(result.current.canPublish).toBe(false);
    expect(result.current.isMuted).toBe(true);
    expect(result.current.isCameraOn).toBe(false);
    expect(result.current.status).toBe('connected');
  });

  it('CA2/CA3 en vivo: al devolverle canPublish se rehabilita SIN prender el micrófono solo', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    const local = lk.instances[0].localParticipant;
    lk.instances[0].micEnabled = false;
    setPublish(false);
    const calls = local.setMicrophoneEnabled.mock.calls.length;

    setPublish(true);
    expect(result.current.canPublish).toBe(true);
    expect(result.current.isMuted).toBe(true);
    expect(local.setMicrophoneEnabled.mock.calls.length).toBe(calls);

    // Ahora sí puede volver a hablar cuando quiera.
    await act(() => result.current.toggleMute());
    expect(local.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    expect(result.current.isMuted).toBe(false);
  });

  it('los cambios de permisos de otro participante no me afectan', async () => {
    const { result } = setup();
    await act(() => result.current.join(A));
    act(() => lk.instances[0].emit('participantPermissionsChanged', undefined, lk.remote('beto')));
    expect(result.current.canPublish).toBe(true);
    expect(result.current.isMuted).toBe(false);
  });

  it('al salir del canal se resetea canPublish', async () => {
    lk.behavior.canPublish = false;
    const { result } = setup();
    await act(() => result.current.join(A));
    await act(() => result.current.leave());
    expect(result.current.canPublish).toBe(true);
  });
});
