import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
// Solo TIPOS en el import estatico: el codigo de livekit-client (pesado) se carga recien al
// unirse a un canal (import() dinamico en join), asi no engorda la carga inicial de la app.
import type * as LiveKit from 'livekit-client';
import type { Participant, RemoteTrack, Room } from 'livekit-client';

import { ApiError, getUserErrorMessage, useAuth, voiceApi } from '@discordia/core';

import { VoiceContext } from './VoiceContext';
import type {
  CallParticipant,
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
  }, []);

  const wireRoom = useCallback(
    (room: Room, lk: LiveKitModule) => {
      const { DisconnectReason, RoomEvent, Track } = lk;
      // Reproducir el audio de los demas: cada pista remota de audio se adjunta a un <audio>.
      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _publication, participant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const element = track.attach();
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

      // Desconexion NO iniciada por mi: otro dispositivo me movio de canal (CA3), me
      // banearon/expulsaron, se borro el canal o se cayo la red.
      room.on(RoomEvent.Disconnected, (reason) => {
        if (roomRef.current !== room) return; // ya lo cerre yo (leave/cambio de canal)
        void teardown().then(() => {
          if (reason !== DisconnectReason.CLIENT_INITIATED) {
            setError('Se cortó tu conexión al canal de voz.');
          }
        });
      });
    },
    [syncMuted, syncScreenShares, syncCameras, teardown],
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

        // 2) Conexion WebRTC al SFU con ese token.
        const lk = await import('livekit-client'); // carga diferida (ver comentario arriba)
        // adaptiveStream/dynacast: el SFU manda la pantalla en la calidad del <video> donde se
        // ve (y nada si nadie la mira), en vez de 1080p a todos.
        const room = new lk.Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;
        wireRoom(room, lk);
        await room.connect(access.url, access.token);
        // Los navegadores bloquean el audio hasta un gesto del usuario: join() nace de un click.
        await room.startAudio().catch(() => undefined);

        // 3) Microfono. Si el usuario lo niega, igual entra como OYENTE (silenciado).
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
    [activeChannel?.id, syncMuted, syncCameras, teardown, wireRoom],
  );

  const leave = useCallback(async () => {
    const channelId = activeChannel?.id;
    await teardown(); // SCRUM-22 CA1: deja de transmitir y recibir audio de inmediato
    if (channelId) {
      // Aviso al servidor para garantizar la desconexion aunque el SFU no se haya enterado.
      // Es idempotente y "best effort": si falla, el webhook de LiveKit igual limpia la presencia.
      await voiceApi.leave(channelId).catch(() => undefined);
    }
  }, [activeChannel?.id, teardown]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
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
    if (!room || sharingRef.current) return;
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
    if (!room || cameraRef.current) return;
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
    ],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}
