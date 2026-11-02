import { useEffect, useRef } from 'react';

import { useVoice } from '../../voice/useVoice';
import type { CallParticipant } from '../../voice/VoiceContext';
import { MicIcon } from '../../components/voice/VoiceIcons';
import { cx } from '../../ui/cx';

/**
 * Cuadricula de video del canal de voz, como en Discord: una tarjeta por cada persona de la
 * llamada. Con la camara encendida muestra el video; si no, su avatar. Se superpone arriba del
 * area de mensajes, sin empujarla. Aparece cuando alguien tiene la camara encendida y desaparece
 * cuando se apagan todas (CA2).
 */
export function CameraGrid() {
  const { cameraShares, callParticipants, liveMuted, speaking, isRoomOpen } = useVoice();
  if (isRoomOpen || cameraShares.length === 0) return null;

  // El ancla no ocupa espacio: la cuadricula se superpone arriba del chat sin empujarlo ni
  // mover el campo de escribir.
  return (
    <div className="pointer-events-none relative z-20 h-0">
      <section
        aria-label="Cámaras"
        className="pointer-events-auto absolute inset-x-3 top-3 grid animate-card-in grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-2 rounded-2xl border border-white/10 bg-surface-sunken/90 p-2 shadow-2xl backdrop-blur-xl"
      >
        {callParticipants.map((participant) => {
          const muted = liveMuted[participant.identity] === true;
          return (
            <ParticipantTile
              isSpeaking={!muted && speaking[participant.identity] === true}
              isMuted={muted}
              key={participant.identity}
              participant={participant}
            />
          );
        })}
      </section>
    </div>
  );
}

interface ParticipantTileProps {
  participant: CallParticipant;
  isMuted: boolean;
  isSpeaking: boolean;
}

/** Una tarjeta: el <video> de su camara, o su avatar. LiveKit le enchufa la pista al montar. */
function ParticipantTile({ participant, isMuted, isSpeaking }: ParticipantTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const track = participant.camera?.track;

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  const label = participant.isLocal ? 'Tú' : participant.name;
  return (
    <figure
      className={cx(
        'relative aspect-video overflow-hidden rounded-xl bg-surface-raised transition-shadow',
        isSpeaking && 'ring-2 ring-success-400',
      )}
      data-speaking={isSpeaking ? 'true' : undefined}
    >
      {track ? (
        <video
          aria-label={participant.isLocal ? 'Tu cámara' : `Cámara de ${participant.name}`}
          autoPlay
          className={cx('h-full w-full object-cover', participant.isLocal && '-scale-x-100')}
          data-mirrored={participant.isLocal || undefined}
          muted
          playsInline
          ref={videoRef}
        />
      ) : (
        <div className="grid h-full place-items-center">
          {participant.avatarUrl ? (
            <img
              alt=""
              className="h-16 w-16 rounded-full object-cover"
              src={participant.avatarUrl}
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-16 w-16 place-items-center rounded-full tone-brand text-xl font-bold"
              data-avatar-initial=""
            >
              {participant.name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
      )}
      <figcaption className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-xs">
        {isMuted && <MicIcon size={14} slashed />}
        <span>{label}</span>
      </figcaption>
    </figure>
  );
}
