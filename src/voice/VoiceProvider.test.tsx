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
  },
  DisconnectReason: { CLIENT_INITIATED: 1, PARTICIPANT_REMOVED: 4 },
  Track: { Kind: { Audio: 'audio', Video: 'video' } },
}));

const voiceApi = vi.hoisted(() => ({ join: vi.fn(), leave: vi.fn() }));
const auth = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null }));

vi.mock('@discordia/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreNamespace>();
  return { ...actual, voiceApi, useAuth: () => ({ user: auth.user }) };
});

const access = (room: string) => ({
  url: 'ws://sfu',
  token: `token-${room}`,
  room,
  identity: 'me',
  expiresInSeconds: 300,
  channel: { id: room, serverId: 's1' },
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
  auth.user = { id: 'me' };
  voiceApi.join.mockImplementation(async (id: string) => access(id));
  voiceApi.leave.mockResolvedValue(undefined);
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
