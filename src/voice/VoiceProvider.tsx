import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
// Solo TIPOS en el import estatico: el codigo de livekit-client (pesado) se carga recien al
// unirse a un canal (import() dinamico en join), asi no engorda la carga inicial de la app.
import type * as LiveKit from 'livekit-client';
import type { Participant, RemoteTrack, Room } from 'livekit-client';

import {
  ApiError,
  callsApi,
  getUserErrorMessage,
  useAuth,
  useCallSignals,
  voiceApi,
} from '@discordia/core';
import type {
  CallAcceptedEvent,
  CallEndedEvent,
  CallIncomingEvent,
  VoiceCall,
} from '@discordia/core';

import { VoiceContext } from './VoiceContext';
import { loadVolumes, saveVolumes, volumeOf, withVolume } from './voiceVolume';
import type { VolumeMap } from './voiceVolume';
import type {
  ActiveCall,
  CallParticipant,
  CallPeer,
  IncomingCall,
  CameraShare,
  ScreenShare,
  VoiceChannelRef,
  VoiceContextValue,
  VoiceStatus,
} from './VoiceContext';

type LiveKitModule = typeof LiveKit;

// Valor de Track.Source.ScreenShare. Va como constante porque livekit-client se carga recien
// al unirse y la foto de pantallas se arma tambien desde toggleScreenShare.
const SCREEN_SHARE_SOURCE = 'screen_share' as LiveKit.Track.Source.ScreenShare;
// Valor de Track.Source.Camera, por el mismo motivo que SCREEN_SHARE_SOURCE.
const CAMERA_SOURCE = 'camera' as LiveKit.Track.Source.Camera;

/** El avatar viaja en la metadata del participante, firmada por el servidor de voz. */
const avatarFromMetadata = (metadata: string | undefined): string | null => {
  try {
    const value = JSON.parse(metadata || '{}') as { avatarUrl?: unknown };
    return typeof value.avatarUrl === 'string' ? value.avatarUrl : null;
  } catch {
    return null;
  }
};

/** Los moviles (y navegadores viejos) no tienen getDisplayMedia: no pueden compartir. */
/** Mensaje para quien estaba en la llamada cuando el servidor la termino. null = no hace falta avisar. */
function endNotice(
  event: CallEndedEvent,
  myId: string | undefined,
  peerName: string,
): string | null {
  const byMe = event.endedBy === myId;
  switch (event.reason) {
    case 'rejected':
      return byMe ? null : `${peerName} rechazó la llamada.`;
    case 'missed':
      return `${peerName} no respondió.`;
    case 'cancelled':
    case 'hangup':
      return byMe ? null : `${peerName} terminó la llamada.`;
    case 'disconnected':
      return 'Se cortó la conexión de la llamada.';
    default:
      return 'No se pudo completar la llamada.';
  }
}

/** Mensaje de un fallo al iniciar o atender una llamada. */
function callErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) {
    const code = caught.body?.code;
    if (code === 'caller_busy') return 'Ya estás en otra llamada.';
    if (code === 'callee_busy') return 'Esa persona está en otra llamada.';
    if (code === 'call_blocked') return 'No podés llamar a este usuario.';
    if (code === 'call_ended') return 'La llamada ya terminó.';
    if (caught.status === 503) return 'El servicio de llamadas no está disponible.';
  }
  return getUserErrorMessage(caught, fallback);
}

const browserCanShareScreen = () =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/**
 * Cerrar el selector de pantalla sin elegir nada rechaza con NotAllowedError (o AbortError):
 * no es un error para el usuario. Si lo bloquea el sistema operativo (macOS sin permiso de
 * grabacion de pantalla) el mensaje lo dice ("by system") y ahi si hay que avisar.
 */
const isPickerCancel = (caught: unknown) =>
  caught instanceof Error &&
  (caught.name === 'AbortError' ||
    (caught.name === 'NotAllowedError' && !/system/i.test(caught.message)));

/**
 * Conexion de voz del cliente web (SCRUM-21/22/23) y pantalla compartida.
 *
 * Reparto de responsabilidades:
 *   - discordia-voice (via voiceApi) decide SI puedo entrar y me da url + token.
 *   - livekit-client me conecta al SFU por WebRTC y transporta el audio.
 *
 * Vive en el AppShell (no en una pantalla) para que el audio NO se corte al navegar entre
 * canales de texto: una llamada de voz sigue mientras uso el resto de la app.
 */
export function VoiceProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [activeChannel, setActiveChannel] = useState<VoiceChannelRef | null>(null);
  const [isRoomOpen, setIsRoomOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveMuted, setLiveMuted] = useState<Record<string, boolean>>({});
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [canPublish, setCanPublish] = useState(true);
  const [canShareScreen] = useState(browserCanShareScreen);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [screenShares, setScreenShares] = useState<ScreenShare[]>([]);
  const [liveStreaming, setLiveStreaming] = useState<Record<string, boolean>>({});
  const [screenError, setScreenError] = useState<string | null>(null);
  const [closedScreenShares, setClosedScreenShares] = useState<Record<string, boolean>>({});
  const [screenFocus, setScreenFocus] = useState<{ identity: string } | null>(null);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraShares, setCameraShares] = useState<CameraShare[]>([]);
  const [callParticipants, setCallParticipants] = useState<CallParticipant[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [locallyMuted, setLocallyMuted] = useState<Record<string, boolean>>({});
  // Volumen de cada participante para mi: se recuerda por cuenta (ver voiceVolume.ts).
  const [localVolumes, setLocalVolumes] = useState<VolumeMap>(() => loadVolumes(user?.id));

  // Espejos en ref de lo que leen los handlers de socket/LiveKit (que no se re-crean por render).
  const activeCallRef = useRef<ActiveCall | null>(null);
  const incomingCallRef = useRef<IncomingCall | null>(null);
  const locallyMutedRef = useRef<Record<string, boolean>>({});
  const localVolumesRef = useRef<VolumeMap>(localVolumes);
  // Llamadas que el servidor ya dio por terminadas (para no conectar el audio de una llamada muerta).
  const endedCallsRef = useRef<Set<string>>(new Set());
  const setActiveCallBoth = useCallback((next: ActiveCall | null) => {
    activeCallRef.current = next;
    setActiveCall(next);
  }, []);
  const setIncomingBoth = useCallback((next: IncomingCall | null) => {
    incomingCallRef.current = next;
    setIncomingCall(next);
  }, []);

  // La Room no vive en el estado de React: es un objeto mutable con sus propios eventos.
  const roomRef = useRef<Room | null>(null);
  // Elementos <audio> de los demas participantes, para quitarlos al irse.
  const audioElementsRef = useRef<Map<string, HTMLMediaElement[]>>(new Map());
  // Evita dos "unirse" simultaneos (doble click mientras conecta).
  const joiningRef = useRef(false);
  // Evita abrir dos selectores de pantalla (doble click mientras el navegador pregunta).
  const sharingRef = useRef(false);
  // Evita dos pedidos de camara seguidos (doble click mientras el navegador pregunta).
  const cameraRef = useRef(false);

  /** Foto del estado de microfono de todos los presentes (yo incluido). */
  const syncMuted = useCallback((room: Room) => {
    const next: Record<string, boolean> = {
      [room.localParticipant.identity]: !room.localParticipant.isMicrophoneEnabled,
    };
    room.remoteParticipants.forEach((participant) => {
      next[participant.identity] = !participant.isMicrophoneEnabled;
    });
    setLiveMuted(next);
  }, []);

  /**
   * Foto de las pantallas compartidas (CA1). Se arma de cero en cada evento, como syncMuted:
   * asi tambien cubre quien entra cuando alguien ya esta compartiendo, y quien deja de
   * compartir desde el boton del navegador ("Dejar de compartir") en vez del nuestro (CA2).
   */
  const syncScreenShares = useCallback((room: Room) => {
    const shares: ScreenShare[] = [];
    const streaming: Record<string, boolean> = {};
    const add = (participant: Participant, isLocal: boolean) => {
      const publication = participant.getTrackPublication(SCREEN_SHARE_SOURCE);
      if (!publication) return;
      streaming[participant.identity] = true;
      // La pista remota existe recien cuando termina la suscripcion (TrackSubscribed).
      const track = publication.videoTrack;
      if (track) {
        shares.push({
          identity: participant.identity,
          name: participant.name || 'Usuario',
          track,
          isLocal,
        });
      }
    };
    add(room.localParticipant, true);
    room.remoteParticipants.forEach((participant) => add(participant, false));
    setScreenShares(shares);
    setLiveStreaming(streaming);
    // Quien dejo de compartir sale de las cerradas: si vuelve a compartir, se ve de nuevo.
    setClosedScreenShares((closed) => {
      const kept = Object.keys(closed).filter((identity) => streaming[identity]);
      return kept.length === Object.keys(closed).length
        ? closed
        : Object.fromEntries(kept.map((identity) => [identity, true]));
    });
    setIsSharingScreen(room.localParticipant.isScreenShareEnabled);
  }, []);

  /**
   * Foto de la llamada y de las camaras encendidas (CA1/CA2), armada de cero igual que las
   * pantallas. Una camara apagada NO se quita de la publicacion: LiveKit la deja muteada, asi
   * que hay que mirar isMuted o el video apagado seguiria mostrandose.
   */
  const syncCameras = useCallback((room: Room) => {
    const people: CallParticipant[] = [];
    const add = (participant: Participant, isLocal: boolean) => {
      const publication = participant.getTrackPublication(CAMERA_SOURCE);
      // La pista remota existe recien cuando termina la suscripcion (TrackSubscribed).
      const track = publication && !publication.isMuted ? publication.videoTrack : undefined;
      const identity = participant.identity;
      const name = participant.name || 'Usuario';
      people.push({
        identity,
        name,
        avatarUrl: avatarFromMetadata(participant.metadata),
        isLocal,
        camera: track ? { identity, name, track, isLocal } : null,
      });
    };
    add(room.localParticipant, true);
    room.remoteParticipants.forEach((participant) => add(participant, false));
    setCallParticipants(people);
    setCameraShares(people.flatMap((person) => (person.camera ? [person.camera] : [])));
    setIsCameraOn(room.localParticipant.isCameraEnabled);
  }, []);

  /** Corta la conexion local y limpia el estado. NO avisa al servidor (lo hace leave()). */
  const teardown = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null; // primero, para que el evento Disconnected no lo trate como "forzado"
    audioElementsRef.current.forEach((elements) => elements.forEach((element) => element.remove()));
    audioElementsRef.current.clear();
    if (room) await room.disconnect();
    setStatus('idle');
    setActiveChannel(null);
    setIsRoomOpen(false);
    setLiveMuted({});
    setSpeaking({});
    setIsMuted(false);
    setMicError(null);
    setCanPublish(true);
    // Al desconectar, LiveKit despublica mi pantalla y los demas dejan de verla (CA2).
    setIsSharingScreen(false);
    setScreenShares([]);
    setLiveStreaming({});
    setScreenError(null);
    setClosedScreenShares({});
    setScreenFocus(null);
    setIsCameraOn(false);
    setCameraShares([]);
    setCallParticipants([]);
    setCameraError(null);
    // Silenciar a alguien es una preferencia de ESTA sesion de voz: al salir se olvida.
    locallyMutedRef.current = {};
    setLocallyMuted({});
    activeCallRef.current = null;
    setActiveCall(null);
  }, []);

  const wireRoom = useCallback(
    (room: Room, lk: LiveKitModule) => {
      const { DisconnectReason, RoomEvent, Track } = lk;
      // Reproducir el audio de los demas: cada pista remota de audio se adjunta a un <audio>.
      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _publication, participant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const element = track.attach();
        // Si ya lo silencie localmente, su audio nuevo (reconexion, pantalla con sonido) nace mudo.
        if (locallyMutedRef.current[participant.identity]) element.muted = true;
        // Lo mismo con el volumen que le elegi (tambien al bot cuando arranca otra cancion).
        element.volume = volumeOf(localVolumesRef.current, participant.identity);
        document.body.appendChild(element);
        const list = audioElementsRef.current.get(participant.identity) ?? [];
        audioElementsRef.current.set(participant.identity, [...list, element]);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _publication, participant) => {
        // Solo los <audio> son nuestros: el <video> de una pantalla lo maneja React
        // (ScreenShareStage) y borrarlo del DOM aca lo romperia.
        if (track.kind !== Track.Kind.Audio) return;
        const detached = track.detach();
        detached.forEach((element) => element.remove());
        // Un participante puede tener mas de un audio (microfono + sonido de su pantalla):
        // solo se olvidan los de esta pista.
        const rest = (audioElementsRef.current.get(participant.identity) ?? []).filter(
          (element) => !detached.includes(element),
        );
        if (rest.length > 0) audioElementsRef.current.set(participant.identity, rest);
        else audioElementsRef.current.delete(participant.identity);
      });

      // Estado de microfono EN VIVO (SCRUM-23 CA1: "los demas ven su estado como silenciado").
      // Ojo: un participante que recien entra NO tiene la pista de microfono todavia, y
      // LiveKit la publica DESPUES de conectarse. Publicar/suscribir una pista no dispara
      // TrackMuted/TrackUnmuted, asi que hay que escuchar tambien esos eventos: si no, el
      // estado queda en "silenciado" (porque no tenia pista) aunque el microfono este abierto.
      // Los mismos eventos mantienen al dia las pantallas compartidas y las camaras.
      const refresh = () => {
        syncMuted(room);
        syncScreenShares(room);
        syncCameras(room);
      };
      room.on(RoomEvent.TrackMuted, refresh);
      room.on(RoomEvent.TrackUnmuted, refresh);
      room.on(RoomEvent.TrackPublished, refresh);
      room.on(RoomEvent.TrackUnpublished, refresh);
      room.on(RoomEvent.TrackSubscribed, refresh);
      room.on(RoomEvent.TrackUnsubscribed, refresh);
      room.on(RoomEvent.LocalTrackPublished, refresh);
      room.on(RoomEvent.LocalTrackUnpublished, refresh);
      room.on(RoomEvent.ParticipantConnected, refresh);
      room.on(RoomEvent.ParticipantDisconnected, refresh);

      // Quien esta hablando ahora (el aro verde). Lo calcula el SFU por nivel de audio y
      // llega en cada cambio con la lista completa de hablantes activos (yo incluido).
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Array<{ identity: string }>) => {
        const next: Record<string, boolean> = {};
        speakers.forEach((participant) => {
          next[participant.identity] = true;
        });
        setSpeaking(next);
      });

      // Aislamiento temporal: voice cambia en vivo mis permisos de publicar. Con
      // canPublish false LiveKit ya despublico microfono, camara y pantalla: la UI queda
      // silenciada. Con true solo se rehabilitan los botones; el microfono NO se prende solo.
      room.on(RoomEvent.ParticipantPermissionsChanged, (_previous, participant) => {
        if (roomRef.current !== room || participant !== room.localParticipant) return;
        const allowed = room.localParticipant.permissions?.canPublish !== false;
        setCanPublish(allowed);
        if (!allowed) {
          setIsMuted(true);
          setIsSharingScreen(false);
          setIsCameraOn(false);
        }
        syncMuted(room);
        syncScreenShares(room);
        syncCameras(room);
      });

      // Desconexion NO iniciada por mi: otro dispositivo me movio de canal (CA3), me
      // banearon/expulsaron, se borro el canal o se cayo la red.
      room.on(RoomEvent.Disconnected, (reason) => {
        if (roomRef.current !== room) return; // ya lo cerre yo (leave/cambio de canal)
        // En una llamada, que se corte el audio casi siempre es porque el otro colgo (el servidor
        // cierra la sala): se avisa como fin de llamada y no como error de conexion.
        const wasCall = activeCallRef.current !== null;
        void teardown().then(() => {
          if (wasCall) setCallNotice('La llamada terminó.');
          else if (reason !== DisconnectReason.CLIENT_INITIATED) {
            setError('Se cortó tu conexión al canal de voz.');
          }
        });
      });
    },
    [syncMuted, syncScreenShares, syncCameras, teardown],
  );

  /**
   * Conexion WebRTC al SFU y microfono, comun a canales y llamadas. Si el usuario niega el
   * microfono igual entra como OYENTE (silenciado).
   */
  const connectAudio = useCallback(
    async (url: string, token: string, { listenOnly = false }: { listenOnly?: boolean } = {}) => {
      const lk = await import('livekit-client'); // carga diferida (ver comentario arriba)
      // adaptiveStream/dynacast: el SFU manda la pantalla en la calidad del <video> donde se
      // ve (y nada si nadie la mira), en vez de 1080p a todos.
      const room = new lk.Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      wireRoom(room, lk);
      await room.connect(url, token);
      // Los navegadores bloquean el audio hasta un gesto del usuario: nace de un click.
      await room.startAudio().catch(() => undefined);
      // Aislado temporalmente (join con timedOutUntil o token sin canPublish): oyente,
      // sin pedir el microfono (LiveKit lo rechazaria).
      if (listenOnly || room.localParticipant.permissions?.canPublish === false) {
        setCanPublish(false);
        setIsMuted(true);
        syncMuted(room);
        syncCameras(room);
        return;
      }
      setCanPublish(true);
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        setIsMuted(false);
      } catch {
        setIsMuted(true);
        setMicError(
          'No pudimos usar tu micrófono. Entraste como oyente: revisa el permiso del navegador.',
        );
      }
      syncMuted(room);
      syncCameras(room);
    },
    [syncMuted, syncCameras, wireRoom],
  );

  const join = useCallback(
    async (channel: VoiceChannelRef) => {
      if (joiningRef.current) return;
      if (roomRef.current && activeChannel?.id === channel.id) return; // ya estoy ahi
      joiningRef.current = true;
      setError(null);
      setStatus('connecting');
      setActiveChannel(channel);
      // En que paso estamos, para saber DONDE falla (el usuario solo ve un mensaje generico).
      let step: 'permiso' | 'sfu' = 'permiso';

      try {
        // CA3 (cambio de canal): primero salgo localmente del canal anterior. El servidor
        // tambien me desconecta del anterior al emitir el token nuevo (cubre 2 dispositivos).
        if (roomRef.current) await teardown();
        setStatus('connecting');
        setActiveChannel(channel);

        // 1) Permiso + token. Si no tengo acceso, esto falla con 403 y NO se abre ninguna conexion.
        const access = await voiceApi.join(channel.id);
        step = 'sfu'; // desde aca el fallo es de la conexion WebRTC con LiveKit

        // 2) Conexion WebRTC al SFU con ese token + 3) microfono (salvo que este aislado).
        await connectAudio(access.url, access.token, { listenOnly: Boolean(access.timedOutUntil) });

        setStatus('connected');
      } catch (caught) {
        // Falla en cualquier paso: no dejamos una conexion a medias.
        // Registrar el error REAL: sin esto, un fallo de red o del SFU es imposible de diagnosticar.
        console.error(`[voz] fallo al unirse (paso: ${step})`, caught);
        await teardown();
        setError(
          // 403 = no tenes acceso o falta el permiso de conectar: mensaje propio y claro.
          caught instanceof ApiError && caught.status === 403
            ? 'No tienes permiso para conectarte a este canal de voz.'
            : caught instanceof ApiError || step === 'permiso'
              ? getUserErrorMessage(caught, 'No pudimos conectarte al canal de voz.')
              : 'No pudimos conectar con el servidor de audio. Revisa que LiveKit esté activo y accesible.',
        );
      } finally {
        joiningRef.current = false;
      }
    },
    [activeChannel?.id, connectAudio, teardown],
  );

  const leave = useCallback(async () => {
    const channelId = activeChannel?.id;
    const callId = activeChannel?.callId;
    await teardown(); // SCRUM-22 CA1: deja de transmitir y recibir audio de inmediato
    if (callId) {
      // Llamada privada: colgar la termina para los dos (o la cancela si todavia suena).
      // Best effort: si falla, al cerrarse mi conexion el webhook de LiveKit la termina igual.
      await callsApi.end(callId).catch(() => undefined);
    } else if (channelId) {
      // Aviso al servidor para garantizar la desconexion aunque el SFU no se haya enterado.
      // Es idempotente y "best effort": si falla, el webhook de LiveKit igual limpia la presencia.
      await voiceApi.leave(channelId).catch(() => undefined);
    }
  }, [activeChannel?.id, activeChannel?.callId, teardown]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room || room.localParticipant.permissions?.canPublish === false) return;
    const enable = !room.localParticipant.isMicrophoneEnabled; // si esta mudo, lo activo
    try {
      // SCRUM-23: silenciar mantiene la conexion y la pista, pero deja de transmitir audio.
      await room.localParticipant.setMicrophoneEnabled(enable);
      setIsMuted(!room.localParticipant.isMicrophoneEnabled);
      setMicError(null);
      syncMuted(room);
    } catch {
      setMicError('No pudimos usar tu micrófono. Revisa el permiso del navegador.');
    }
  }, [syncMuted]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room || sharingRef.current || room.localParticipant.permissions?.canPublish === false)
      return;
    sharingRef.current = true;
    const enable = !room.localParticipant.isScreenShareEnabled;
    try {
      // CA1/CA2: publica (o despublica) la pista de pantalla. El navegador muestra su selector
      // de pantalla/ventana/pestaña; `audio` ofrece compartir tambien el sonido (ej. un video).
      await room.localParticipant.setScreenShareEnabled(enable, { audio: true });
      setScreenError(null);
      // Al empezar a compartir se abre la sala: ahi se ve la pantalla grande y a la gente.
      if (enable) setIsRoomOpen(true);
    } catch (caught) {
      if (!isPickerCancel(caught)) {
        console.error('[voz] fallo al compartir pantalla', caught);
        setScreenError('No pudimos compartir tu pantalla. Revisa el permiso del navegador.');
      }
    } finally {
      sharingRef.current = false;
      if (roomRef.current === room) syncScreenShares(room);
    }
  }, [syncScreenShares]);

  const closeScreenShare = useCallback((identity: string) => {
    setClosedScreenShares((closed) => ({ ...closed, [identity]: true }));
  }, []);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room || cameraRef.current || room.localParticipant.permissions?.canPublish === false)
      return;
    cameraRef.current = true;
    const enable = !room.localParticipant.isCameraEnabled;
    try {
      // CA1/CA2: publica (o despublica) la pista de camara. Solo toca el video: el microfono sigue igual.
      await room.localParticipant.setCameraEnabled(enable);
      setCameraError(null);
      // Al prender la camara se abre la sala, igual que al compartir pantalla.
      if (enable) setIsRoomOpen(true);
    } catch (caught) {
      console.error('[voz] fallo al encender la camara', caught);
      setCameraError('No pudimos usar tu cámara. Revisa el permiso del navegador.');
    } finally {
      cameraRef.current = false;
      if (roomRef.current === room) syncCameras(room);
    }
  }, [syncCameras]);

  const watchScreenShare = useCallback((identity: string) => {
    setClosedScreenShares((closed) => {
      if (!closed[identity]) return closed;
      const rest = { ...closed };
      delete rest[identity];
      return rest;
    });
    setScreenFocus({ identity });
    // Ver una pantalla tambien lleva a la sala completa.
    setIsRoomOpen(true);
  }, []);

  // ---- Llamadas privadas ----

  /** Pone la sesion de audio de una llamada: activeChannel (para la barra y la sala) + activeCall. */
  const enterCall = useCallback(
    (call: VoiceCall, peer: CallPeer, role: ActiveCall['role']) => {
      setActiveChannel({ id: call.id, name: peer.name, serverId: null, callId: call.id });
      setActiveCallBoth({
        id: call.id,
        conversationId: call.conversationId,
        peer,
        role,
        phase: call.status === 'active' ? 'active' : 'ringing',
      });
    },
    [setActiveCallBoth],
  );

  const startCall = useCallback(
    async (conversationId: string, peer: CallPeer, options?: { video?: boolean }) => {
      if (joiningRef.current || activeCallRef.current) return;
      joiningRef.current = true;
      setError(null);
      setCallNotice(null);
      setStatus('connecting');
      let callId: string | null = null;
      try {
        // Ya estoy en un canal de voz: salgo de ahi (igual que al cambiar de canal).
        if (roomRef.current) await teardown();
        setStatus('connecting');
        const started = await callsApi.start(conversationId);
        callId = started.call.id;
        enterCall(started.call, peer, 'caller');
        // Me conecto de entrada: asi quien llamo ya esta en la sala cuando atienden, y si cierra
        // la pestaña mientras suena, el webhook de LiveKit lo detecta y cancela la llamada.
        await connectAudio(started.access.url, started.access.token);
        if (endedCallsRef.current.has(started.call.id)) {
          // El otro rechazo (o venció) mientras conectaba: no dejo el audio colgado.
          await teardown();
          return;
        }
        setStatus('connected');
        // Videollamada: la camara se enciende apenas conecta. Si el permiso falla, avisa y la llamada sigue.
        if (options?.video) await toggleCamera();
      } catch (caught) {
        console.error('[voz] fallo al iniciar la llamada', caught);
        if (callId) await callsApi.end(callId).catch(() => undefined);
        await teardown();
        // Si el servidor ya la dio por terminada, el aviso del fin ya explica lo que paso.
        if (!callId || !endedCallsRef.current.has(callId)) {
          setError(callErrorMessage(caught, 'No pudimos iniciar la llamada.'));
        }
      } finally {
        joiningRef.current = false;
      }
    },
    [connectAudio, enterCall, teardown, toggleCamera],
  );

  const acceptCall = useCallback(async () => {
    const incoming = incomingCallRef.current;
    if (!incoming || joiningRef.current) return;
    joiningRef.current = true;
    setError(null);
    setCallNotice(null);
    try {
      // Mientras suena la llamada NO se toca el canal de voz: sigo conectado ahi hasta apretar
      // "Atender". Y ni siquiera al apretar: primero el servidor confirma que la llamada sigue
      // viva; si ya terminó (409) o falla, me quedo en mi canal en vez de quedar sin nada.
      const accepted = await callsApi.accept(incoming.id);
      // Recien con la llamada aceptada, atenderla me saca del canal de voz en el que estaba.
      if (roomRef.current) await teardown();
      setStatus('connecting');
      setIncomingBoth(null);
      enterCall(accepted.call, incoming.caller, 'callee');
      await connectAudio(accepted.access.url, accepted.access.token);
      if (endedCallsRef.current.has(incoming.id)) {
        await teardown();
        return;
      }
      setStatus('connected');
    } catch (caught) {
      console.error('[voz] fallo al atender la llamada', caught);
      setIncomingBoth(null);
      // Solo se limpia la sesión si ya era la de la llamada; si el accept falló, el canal
      // de voz en el que estaba sigue intacto.
      if (activeCallRef.current?.id === incoming.id) await teardown();
      setError(callErrorMessage(caught, 'No pudimos atender la llamada.'));
    } finally {
      joiningRef.current = false;
    }
  }, [connectAudio, enterCall, setIncomingBoth, teardown]);

  const rejectCall = useCallback(async () => {
    const incoming = incomingCallRef.current;
    if (!incoming) return;
    setIncomingBoth(null); // el aviso se cierra al instante; el servidor se entera despues
    await callsApi.reject(incoming.id).catch(() => undefined);
  }, [setIncomingBoth]);

  // Señales en tiempo real: el otro atendio, rechazo, corto, o me estan llamando.
  const onIncoming = useCallback(
    (event: CallIncomingEvent) => {
      if (event.calleeId !== user?.id) return;
      setCallNotice(null);
      setIncomingBoth({
        id: event.callId,
        conversationId: event.conversationId,
        caller: { id: event.callerId, ...event.caller },
        expiresAt: event.expiresAt,
      });
    },
    [setIncomingBoth, user?.id],
  );
  const onAccepted = useCallback(
    (event: CallAcceptedEvent) => {
      // Atendio en otro dispositivo mio (o aca): el aviso de llamada entrante se cierra.
      if (incomingCallRef.current?.id === event.callId) setIncomingBoth(null);
      const current = activeCallRef.current;
      if (current?.id === event.callId) setActiveCallBoth({ ...current, phase: 'active' });
    },
    [setActiveCallBoth, setIncomingBoth],
  );
  const onEnded = useCallback(
    (event: CallEndedEvent) => {
      endedCallsRef.current.add(event.callId);
      const incoming = incomingCallRef.current;
      if (incoming?.id === event.callId) {
        setIncomingBoth(null);
        if (event.reason === 'missed' || event.reason === 'cancelled') {
          setCallNotice(`Llamada perdida de ${incoming.caller.name}.`);
        }
      }
      const current = activeCallRef.current;
      if (current?.id === event.callId) {
        // El servidor ya cerro la sala: corto mi lado y aviso por que (CA3/CA4).
        const notice = endNotice(event, user?.id, current.peer.name);
        void teardown().then(() => setCallNotice(notice));
      }
    },
    [setIncomingBoth, teardown, user?.id],
  );
  // Al (re)conectar el socket, o al abrir/recargar la app, se repara lo que se pudo perder.
  const onSignalsConnected = useCallback(() => {
    if (joiningRef.current) return;
    void callsApi
      .current()
      .then(async ({ call }) => {
        if (joiningRef.current) return;
        const mine = activeCallRef.current;
        const incoming = incomingCallRef.current;
        if (!call) {
          if (incoming) setIncomingBoth(null);
          if (mine) {
            await teardown();
            setCallNotice('La llamada terminó.');
          }
          return;
        }
        const isCallee = call.calleeId === user?.id;
        if (call.status === 'ringing' && isCallee && !incoming && !mine) {
          setIncomingBoth({
            id: call.id,
            conversationId: call.conversationId,
            caller: { id: call.callerId, ...call.caller },
            expiresAt: call.expiresAt,
          });
        } else if (call.status === 'active' && !mine && !roomRef.current) {
          // Recarga de pagina en plena llamada: vuelvo al audio con un token nuevo.
          joiningRef.current = true;
          try {
            const resumed = await callsApi.access(call.id);
            const peer: CallPeer = isCallee
              ? { id: call.callerId, ...call.caller }
              : { id: call.calleeId, name: 'Llamada privada', avatarUrl: null };
            setStatus('connecting');
            enterCall(resumed.call, peer, isCallee ? 'callee' : 'caller');
            await connectAudio(resumed.access.url, resumed.access.token);
            setStatus('connected');
          } catch {
            await teardown();
          } finally {
            joiningRef.current = false;
          }
        }
      })
      .catch(() => undefined); // sin red: la proxima reconexion lo reintenta
  }, [connectAudio, enterCall, setIncomingBoth, teardown, user?.id]);
  useCallSignals({ onIncoming, onAccepted, onEnded, onConnected: onSignalsConnected });

  // Si nadie contesta y se pierde el aviso del servidor, la llamada entrante se apaga sola.
  useEffect(() => {
    if (!incomingCall) return;
    const remaining = Date.parse(incomingCall.expiresAt) - Date.now();
    const timer = setTimeout(
      () => {
        if (incomingCallRef.current?.id === incomingCall.id) setIncomingBoth(null);
      },
      Math.max(remaining, 0) + 1000,
    );
    return () => clearTimeout(timer);
  }, [incomingCall, setIncomingBoth]);

  // ---- Silenciar a otro participante solo para mi ----
  const toggleLocalMute = useCallback((identity: string) => {
    const room = roomRef.current;
    if (!room || identity === room.localParticipant.identity) return;
    const muted = !locallyMutedRef.current[identity];
    const next = { ...locallyMutedRef.current };
    if (muted) next[identity] = true;
    else delete next[identity];
    locallyMutedRef.current = next;
    setLocallyMuted(next);
    // Solo se apagan MIS <audio>: lo que transmite el otro y lo que oyen los demas no cambia.
    audioElementsRef.current.get(identity)?.forEach((element) => {
      element.muted = muted;
    });
  }, []);

  // ---- Volumen de salida de otro participante solo para mi ----
  // Si cambia la cuenta (logout/login en la misma pestana), se cargan SUS volumenes.
  useEffect(() => {
    const volumes = loadVolumes(user?.id);
    localVolumesRef.current = volumes;
    setLocalVolumes(volumes);
  }, [user?.id]);

  const setLocalVolume = useCallback(
    (identity: string, volume: number) => {
      // A uno mismo no se lo oye (no se reproduce el propio microfono): no hay nada que ajustar.
      const selfId = roomRef.current?.localParticipant.identity ?? user?.id;
      if (identity === selfId) return;
      const next = withVolume(localVolumesRef.current, identity, volume);
      localVolumesRef.current = next;
      setLocalVolumes(next);
      saveVolumes(user?.id, next);
      // Solo cambian MIS <audio>; el silenciado local (element.muted) queda como estaba.
      const effective = volumeOf(next, identity);
      audioElementsRef.current.get(identity)?.forEach((element) => {
        element.volume = effective;
      });
    },
    [user?.id],
  );

  const openRoom = useCallback(() => setIsRoomOpen(true), []);
  const closeRoom = useCallback(() => setIsRoomOpen(false), []);

  // Cerrar sesion (o desmontar la app) corta el audio: no puede quedar una llamada huerfana.
  useEffect(() => {
    if (!user && roomRef.current) void teardown();
  }, [user, teardown]);
  useEffect(
    () => () => {
      void teardown();
    },
    [teardown],
  );

  const value = useMemo<VoiceContextValue>(
    () => ({
      status,
      activeChannel,
      isRoomOpen,
      openRoom,
      closeRoom,
      isMuted,
      liveMuted,
      speaking,
      error,
      micError,
      canPublish,
      canShareScreen,
      isSharingScreen,
      screenShares,
      liveStreaming,
      screenError,
      closedScreenShares,
      screenFocus,
      join,
      leave,
      toggleMute,
      toggleScreenShare,
      closeScreenShare,
      watchScreenShare,
      isCameraOn,
      cameraShares,
      callParticipants,
      cameraError,
      toggleCamera,
      dismissError: () => setError(null),
      activeCall,
      incomingCall,
      callNotice,
      startCall,
      acceptCall,
      rejectCall,
      dismissCallNotice: () => setCallNotice(null),
      locallyMuted,
      toggleLocalMute,
      localVolumes,
      setLocalVolume,
    }),
    [
      status,
      activeChannel,
      isRoomOpen,
      openRoom,
      closeRoom,
      isMuted,
      liveMuted,
      speaking,
      error,
      micError,
      canPublish,
      canShareScreen,
      isSharingScreen,
      screenShares,
      liveStreaming,
      screenError,
      closedScreenShares,
      screenFocus,
      join,
      leave,
      toggleMute,
      toggleScreenShare,
      closeScreenShare,
      watchScreenShare,
      isCameraOn,
      cameraShares,
      callParticipants,
      cameraError,
      toggleCamera,
      activeCall,
      incomingCall,
      callNotice,
      startCall,
      acceptCall,
      rejectCall,
      locallyMuted,
      toggleLocalMute,
      localVolumes,
      setLocalVolume,
    ],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}
