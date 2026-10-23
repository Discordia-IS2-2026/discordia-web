import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
// Solo TIPOS en el import estatico: el codigo de livekit-client (pesado) se carga recien al
// unirse a un canal (import() dinamico en join), asi no engorda la carga inicial de la app.
import type * as LiveKit from 'livekit-client';
import type { RemoteTrack, Room } from 'livekit-client';

import { ApiError, getUserErrorMessage, useAuth, voiceApi } from '@discordia/core';

import { VoiceContext } from './VoiceContext';
import type { VoiceChannelRef, VoiceContextValue, VoiceStatus } from './VoiceContext';

type LiveKitModule = typeof LiveKit;

/**
 * Conexion de AUDIO del cliente web (SCRUM-21/22/23).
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
  const [isMuted, setIsMuted] = useState(false);
  const [liveMuted, setLiveMuted] = useState<Record<string, boolean>>({});
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  // La Room no vive en el estado de React: es un objeto mutable con sus propios eventos.
  const roomRef = useRef<Room | null>(null);
  // Elementos <audio> de los demas participantes, para quitarlos al irse.
  const audioElementsRef = useRef<Map<string, HTMLMediaElement[]>>(new Map());
  // Evita dos "unirse" simultaneos (doble click mientras conecta).
  const joiningRef = useRef(false);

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

  /** Corta la conexion local y limpia el estado. NO avisa al servidor (lo hace leave()). */
  const teardown = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null; // primero, para que el evento Disconnected no lo trate como "forzado"
    audioElementsRef.current.forEach((elements) => elements.forEach((element) => element.remove()));
    audioElementsRef.current.clear();
    if (room) await room.disconnect();
    setStatus('idle');
    setActiveChannel(null);
    setLiveMuted({});
    setSpeaking({});
    setIsMuted(false);
    setMicError(null);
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
        track.detach().forEach((element) => element.remove());
        audioElementsRef.current.delete(participant.identity);
      });

      // Estado de microfono EN VIVO (SCRUM-23 CA1: "los demas ven su estado como silenciado").
      // Ojo: un participante que recien entra NO tiene la pista de microfono todavia, y
      // LiveKit la publica DESPUES de conectarse. Publicar/suscribir una pista no dispara
      // TrackMuted/TrackUnmuted, asi que hay que escuchar tambien esos eventos: si no, el
      // estado queda en "silenciado" (porque no tenia pista) aunque el microfono este abierto.
      const refresh = () => syncMuted(room);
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
    [syncMuted, teardown],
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
        const room = new lk.Room();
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
          setMicError('No pudimos usar tu micrófono. Entraste como oyente: revisa el permiso del navegador.');
        }

        syncMuted(room);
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
    [activeChannel?.id, syncMuted, teardown, wireRoom],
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
      isMuted,
      liveMuted,
      speaking,
      error,
      micError,
      join,
      leave,
      toggleMute,
      dismissError: () => setError(null),
    }),
    [status, activeChannel, isMuted, liveMuted, speaking, error, micError, join, leave, toggleMute],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}
